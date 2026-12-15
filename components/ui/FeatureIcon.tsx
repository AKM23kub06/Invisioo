import {
  ArrowUpDown,
  Bell,
  CircleParking,
  CornerDownRight,
  DoorOpen,
  Grip,
  Toilet,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import type { FeatureId } from "@/lib/features";

const ICONS: Record<FeatureId, LucideIcon> = {
  ramp: TrendingUp,
  elevator: ArrowUpDown,
  call_button: Bell,
  tactile_paving: Grip,
  curb_cut: CornerDownRight,
  disabled_parking: CircleParking,
  accessible_toilet: Toilet,
  step_free: DoorOpen,
};

export default function FeatureIcon({
  id,
  className = "w-4 h-4",
}: {
  id: FeatureId;
  className?: string;
}) {
  const Icon = ICONS[id];
  return <Icon className={`${className} shrink-0`} aria-hidden />;
}
