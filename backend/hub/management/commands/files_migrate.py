"""Convert stored files to the compressed + encrypted DQE1 format in place, add image variants, rotate keys.

    python manage.py files_migrate                 # dry run: report what would change, write nothing
    python manage.py files_migrate --apply         # convert (takes an encrypted safety backup first)
    python manage.py files_migrate --apply --rotate   # also re-encrypt files under an old key with the current key
    python manage.py files_migrate --verify        # decrypt every file and check its SHA-256 (no changes)

Safe to stop and run again: each file is converted in its own transaction and files already done are skipped, so a
second run continues where the first stopped. Every converted file is decrypted again and compared by SHA-256 with
the original plaintext before the row is updated; a mismatch leaves the row untouched and is reported.
"""
import hashlib
import time
from io import BytesIO

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from hub import models as m
from hub.services import crypto, files


def _sha(b):
    return hashlib.sha256(b).hexdigest()


def _kib(n):
    return f"{n / 1024:,.0f} KiB"


class Command(BaseCommand):
    help = "Convert stored files to compressed + AES-GCM encrypted storage with image variants (dry run by default)."

    def add_arguments(self, parser):
        parser.add_argument("--apply", action="store_true", help="Write the changes (default is a dry run).")
        parser.add_argument("--rotate", action="store_true", help="Re-encrypt files under an old key with FILE_ENCRYPTION_KEY.")
        parser.add_argument("--verify", action="store_true", help="Only decrypt and check every file's hash.")
        parser.add_argument("--limit", type=int, default=0, help="Stop after this many conversions (0 = all).")
        parser.add_argument("--no-backup", action="store_true", help="Skip the safety backup before --apply.")

    def handle(self, *args, **o):
        if o["verify"]:
            return self._verify()
        apply, rotate = o["apply"], o["rotate"]
        if apply and not o["no_backup"]:
            self._safety_backup()
        kid = crypto.current_key()[0]
        st = {"seen": 0, "done": 0, "skipped": 0, "failed": 0, "before": 0, "after": 0}
        t0 = time.monotonic()
        qs = m.StoredFile.objects.defer("data").order_by("created_at", "pk")
        for f in qs.iterator(chunk_size=50):
            st["seen"] += 1
            if o["limit"] and st["done"] >= o["limit"]:
                break
            try:
                changed = self._one(f, kid, apply, rotate, st)
            except Exception as exc:  # report and continue; the row is left as it was
                st["failed"] += 1
                self.stderr.write(f"  ✖ {f.pk} {f.name[:40]}: {exc}")
                continue
            st["done" if changed else "skipped"] += 1
        mode = "converted" if apply else "would convert"
        self.stdout.write(self.style.SUCCESS(
            f"{st['seen']} files: {mode} {st['done']}, already done {st['skipped']}, failed {st['failed']} "
            f"in {time.monotonic() - t0:.1f}s. Storage of the converted files: {_kib(st['before'])} → {_kib(st['after'])}"
            f" (variants included)."))
        if not apply and st["done"]:
            self.stdout.write("Dry run: nothing was written. Run again with --apply.")
        if st["failed"]:
            raise CommandError(f"{st['failed']} file(s) could not be converted; see above.")

    def _one(self, f, kid, apply, rotate, st):
        blob = files._load(m.StoredFile, f.pk)
        legacy = not crypto.is_envelope(blob)
        old_key = (not legacy) and crypto.Envelope(blob).key_id != kid
        variants = list(f.variants.defer("data")) if f.kind == "image" else []
        stale_variants = [v for v in variants if rotate and crypto.Envelope(bytes(m.FileVariant.objects.filter(pk=v.pk)
                                                                                 .values_list("data", flat=True)[0])).key_id != kid]
        want_variants = f.kind == "image" and f.width is None  # width is set once an image has been through here
        reseal = legacy or (rotate and old_key)
        if not (reseal or stale_variants or want_variants or not f.sha256):
            return False
        plain = crypto.unseal(blob, f.pk)
        digest = _sha(plain)
        if f.sha256 and f.sha256 != digest:
            raise CommandError("stored hash doesn't match the decrypted file (corrupt?)")
        new_blob = crypto.seal(plain, f.pk, compress=f.kind != "backup" and crypto.should_compress(f.content_type)) if reseal else blob
        if _sha(crypto.unseal(new_blob, f.pk)) != digest:
            raise CommandError("verification after re-encryption failed")
        fields = {"data": new_blob, "sha256": digest, "stored_size": len(new_blob)}
        made = {}
        if want_variants:
            made = files.make_variants(plain)
            try:
                from PIL import Image

                fields["width"], fields["height"] = Image.open(BytesIO(plain)).size
            except Exception:
                fields["width"], fields["height"] = 0, 0
        st["before"] += len(blob) + sum(v.stored_size for v in variants)
        # 53 bytes = DQE1 header + GCM tag of a one-chunk variant
        st["after"] += len(new_blob) + sum(len(b) + 53 for b, _, _ in made.values()) + sum(v.stored_size for v in variants)
        if apply:
            with transaction.atomic():
                m.StoredFile.objects.filter(pk=f.pk).update(**fields)
                for label, (vb, vw, vh) in made.items():
                    files.add_variant(f, label, vb, vw, vh)
                for v in stale_variants:
                    vplain = crypto.unseal(m.FileVariant.objects.filter(pk=v.pk).values_list("data", flat=True)[0], f"{f.pk}:{v.label}")
                    files.add_variant(f, v.label, vplain, v.width, v.height)
            files.forget(f.pk)
        return True

    def _verify(self):
        ok = bad = 0
        for f in m.StoredFile.objects.defer("data").order_by("created_at", "pk").iterator(chunk_size=50):
            try:
                good = files.verify(f)
            except Exception as exc:
                good = False
                self.stderr.write(f"  ✖ {f.pk} {f.name[:40]}: {exc}")
            ok, bad = (ok + 1, bad) if good else (ok, bad + 1)
        self.stdout.write(self.style.SUCCESS(f"{ok} files verified") if not bad else self.style.ERROR(f"{ok} ok, {bad} failed"))
        if bad:
            raise CommandError(f"{bad} file(s) failed verification")

    def _safety_backup(self):
        from hub.services.backup import build_backup, save_local_copy

        name, blob, _ = build_backup()
        stored = save_local_copy("pre-files-migrate-" + name, blob)
        m.BackupRecord.objects.create(kind="safety", period="before files_migrate", file_name="pre-files-migrate-" + name,
                                      file=stored, size=len(blob), detail="Automatic snapshot before converting stored files")
        self.stdout.write(f"Safety backup kept (encrypted, Admin → Backups): pre-files-migrate-{name}")
