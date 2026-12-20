import { GoogleLogin, useGoogleOneTapLogin } from "@react-oauth/google";
import { profileFromGoogleCredential } from "../lib/visitor";

/**
 * Google One Tap for the WhatsApp booking forms (only rendered when GOOGLE_CLIENT_ID is set).
 * auto_select: someone who already approved this site with Google is signed in without a click (Google shows its
 * own "Signing you in" notice); everyone else sees Google's one-tap prompt and decides. Nothing is read
 * from the browser by us: we only get the name and email inside the token Google hands back.
 */
export function GoogleOneTapEmail({ onProfile, disabled }) {
  useGoogleOneTapLogin({
    onSuccess: (r) => { const p = profileFromGoogleCredential(r.credential); if (p.email) onProfile(p); },
    onError: () => {},
    auto_select: true,
    cancel_on_tap_outside: true,
    use_fedcm_for_prompt: true,
    disabled,
  });
  return null;
}

/** The visible alternative: Google's own "Continue with Google" button. */
export function GoogleEmailButton({ onProfile }) {
  return (
    <div className="row wrap" style={{ gap: 10 }}>
      <span className="hint">Or fill it from your Google account:</span>
      <GoogleLogin size="medium" shape="pill" text="continue_with" use_fedcm_for_button
        onSuccess={(r) => { const p = profileFromGoogleCredential(r.credential); if (p.email) onProfile(p); }} onError={() => {}} />
    </div>
  );
}
