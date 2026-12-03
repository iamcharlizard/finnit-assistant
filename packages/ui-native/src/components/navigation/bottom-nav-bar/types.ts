import type { LucideIcon } from 'lucide-react-native';

export interface BottomNavTab {
  key: string;
  label: string;
  icon: LucideIcon;
  active: boolean;
  onPress: () => void;
}

export interface BottomNavAction {
  key: string;
  label: string;
  icon: LucideIcon;
  /** Icon color token, e.g. '--expense'. */
  tone: `--${string}`;
  onPress: () => void;
}
