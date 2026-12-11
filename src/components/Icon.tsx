import { Icon as NshIcon } from "nsh-icon";
import {
  Archive,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Bot,
  Boxes,
  Brain,
  ChartColumn,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CirclePlus,
  CircleUser,
  Command,
  Copy,
  Ellipsis,
  FileCode,
  Folder,
  FolderKanban,
  FolderOpen,
  FolderPlus,
  FolderUp,
  Gauge,
  GitBranch,
  GitCompare,
  Globe,
  Inbox,
  Info,
  Keyboard,
  Languages,
  ListTodo,
  LogOut,
  MessageSquare,
  MonitorSmartphone,
  Palette,
  PanelLeft,
  PanelRight,
  Paperclip,
  Pencil,
  Pin,
  Play,
  Plug,
  Plus,
  RefreshCw,
  RotateCcwClock,
  Search,
  Server,
  Settings,
  Shield,
  SlidersVertical,
  Sparkles,
  Square,
  Tag,
  Target,
  Terminal,
  Timer,
  Trash,
  Upload,
  Users,
  Wrench,
  X,
  Zap,
} from "nsh-icon-lucide";
import { activeTheme } from "../theme/themeStore";

const ICONS = {
  archive: Archive,
  "arrow-left": ArrowLeft,
  "arrow-up": ArrowUp,
  "bar-chart-3": ChartColumn,
  "book-open": BookOpen,
  bot: Bot,
  boxes: Boxes,
  brain: Brain,
  "chart-column": ChartColumn,
  check: Check,
  "chevron-down": ChevronDown,
  "chevron-right": ChevronRight,
  "chevron-up": ChevronUp,
  "circle-plus": CirclePlus,
  "circle-user": CircleUser,
  command: Command,
  copy: Copy,
  "file-code": FileCode,
  "folder-kanban": FolderKanban,
  "folder-open": FolderOpen,
  "folder-plus": FolderPlus,
  "folder-up": FolderUp,
  folder: Folder,
  gauge: Gauge,
  "git-branch": GitBranch,
  "git-compare": GitCompare,
  globe: Globe,
  history: RotateCcwClock,
  inbox: Inbox,
  info: Info,
  keyboard: Keyboard,
  languages: Languages,
  "list-todo": ListTodo,
  "log-out": LogOut,
  "message-square": MessageSquare,
  "monitor-smartphone": MonitorSmartphone,
  "more-horizontal": Ellipsis,
  palette: Palette,
  "panel-left": PanelLeft,
  "panel-right": PanelRight,
  paperclip: Paperclip,
  pencil: Pencil,
  pin: Pin,
  play: Play,
  plug: Plug,
  plus: Plus,
  "refresh-cw": RefreshCw,
  search: Search,
  server: Server,
  settings: Settings,
  shield: Shield,
  sliders: SlidersVertical,
  sparkles: Sparkles,
  square: Square,
  tag: Tag,
  target: Target,
  terminal: Terminal,
  timer: Timer,
  "trash-2": Trash,
  upload: Upload,
  users: Users,
  wrench: Wrench,
  x: X,
  zap: Zap,
} as const;

export type IconName = keyof typeof ICONS;

function applyIconColor(uri: string, color?: string): string {
  const resolved = color ?? activeTheme().tokens.textSecondary;
  return uri.replace(/currentColor/gi, encodeURIComponent(resolved));
}

/** Renders an on-demand bundled Lucide vector icon via `nsh-icon` tinted with Beatrice theme tokens. */
export function Icon(props: {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
  label?: string;
}) {
  const size = () => props.size ?? 15;
  return (
    <NshIcon
      icon={applyIconColor(ICONS[props.name], props.color)}
      size={size()}
      strokeWidth={props.strokeWidth ?? 1.8}
      label={props.label}
      style={{ flexShrink: 0 }}
    />
  );
}
