/** Icons referenced by name (from the API or config). Importing them explicitly keeps the bundle small. */
import {
  Archive, Baby, BadgePercent, Blocks, Building2, CalendarPlus, CalendarSearch, CalendarX, Car, CircleDot, Clapperboard, Clock, Coffee, Coins, Crosshair, Dice5, Fish,
  Gamepad, Gamepad2, Ghost, Glasses, History, Inbox, Joystick, Layers, Mail, MailOpen, MicVocal, Monitor, Orbit, Package, PackagePlus, Plane,
  Receipt, Sailboat, ScanLine, ShieldX, Smartphone, Sparkles, Spade, Table, Target, Ticket, TreePalm, Trophy, UserPlus, Users, UtensilsCrossed, Wind,
} from "lucide-react";

export const ICONS = {
  Archive, Baby, BadgePercent, Blocks, Building2, CalendarPlus, CalendarSearch, CalendarX, Car, CircleDot, Clapperboard, Clock, Coffee, Coins, Crosshair, Dice5, Fish,
  Gamepad, Gamepad2, Ghost, Glasses, History, Inbox, Joystick, Layers, Mail, MailOpen, MicVocal, Monitor, Orbit, Package, PackagePlus, Plane,
  Receipt, Sailboat, ScanLine, ShieldX, Smartphone, Sparkles, Spade, Table, Target, Ticket, TreePalm, Trophy, UserPlus, Users, UtensilsCrossed, Wind,
};

/** "dice-5" → "Dice5", "gamepad-2" → "Gamepad2" */
export const iconFor = (name, fallback = Gamepad2) => {
  const key = String(name || "").split("-").map((p) => (p ? p[0].toUpperCase() + p.slice(1) : "")).join("");
  return ICONS[key] || ICONS[name] || fallback;
};
