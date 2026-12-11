import { Image } from "nsh";

import arrowLeft from "../../assets/icons/arrow-left.svg";
import arrowUp from "../../assets/icons/arrow-up.svg";
import bookOpen from "../../assets/icons/book-open.svg";
import bot from "../../assets/icons/bot.svg";
import boxes from "../../assets/icons/boxes.svg";
import brain from "../../assets/icons/brain.svg";
import chartColumn from "../../assets/icons/chart-column.svg";
import chevronDown from "../../assets/icons/chevron-down.svg";
import chevronRight from "../../assets/icons/chevron-right.svg";
import circlePlus from "../../assets/icons/circle-plus.svg";
import circleUser from "../../assets/icons/circle-user.svg";
import fileCode from "../../assets/icons/file-code.svg";
import folderKanban from "../../assets/icons/folder-kanban.svg";
import folderOpen from "../../assets/icons/folder-open.svg";
import folderUp from "../../assets/icons/folder-up.svg";
import folder from "../../assets/icons/folder.svg";
import gauge from "../../assets/icons/gauge.svg";
import gitCompare from "../../assets/icons/git-compare.svg";
import globe from "../../assets/icons/globe.svg";
import inbox from "../../assets/icons/inbox.svg";
import languages from "../../assets/icons/languages.svg";
import listTodo from "../../assets/icons/list-todo.svg";
import logOut from "../../assets/icons/log-out.svg";
import messageSquare from "../../assets/icons/message-square.svg";
import monitorSmartphone from "../../assets/icons/monitor-smartphone.svg";
import palette from "../../assets/icons/palette.svg";
import panelLeft from "../../assets/icons/panel-left.svg";
import panelRight from "../../assets/icons/panel-right.svg";
import pin from "../../assets/icons/pin.svg";
import plus from "../../assets/icons/plus.svg";
import refreshCw from "../../assets/icons/refresh-cw.svg";
import search from "../../assets/icons/search.svg";
import server from "../../assets/icons/server.svg";
import settings from "../../assets/icons/settings.svg";
import shield from "../../assets/icons/shield.svg";
import sparkles from "../../assets/icons/sparkles.svg";
import square from "../../assets/icons/square.svg";
import target from "../../assets/icons/target.svg";
import terminal from "../../assets/icons/terminal.svg";
import users from "../../assets/icons/users.svg";
import wrench from "../../assets/icons/wrench.svg";
import zap from "../../assets/icons/zap.svg";

const ICONS = {
  "arrow-left": arrowLeft,
  "arrow-up": arrowUp,
  "book-open": bookOpen,
  bot,
  boxes,
  brain,
  "chart-column": chartColumn,
  "chevron-down": chevronDown,
  "chevron-right": chevronRight,
  "circle-plus": circlePlus,
  "circle-user": circleUser,
  "file-code": fileCode,
  "folder-kanban": folderKanban,
  "folder-open": folderOpen,
  "folder-up": folderUp,
  folder,
  gauge,
  "git-compare": gitCompare,
  globe,
  inbox,
  languages,
  "list-todo": listTodo,
  "log-out": logOut,
  "message-square": messageSquare,
  "monitor-smartphone": monitorSmartphone,
  palette,
  "panel-left": panelLeft,
  "panel-right": panelRight,
  pin,
  plus,
  "refresh-cw": refreshCw,
  search,
  server,
  settings,
  shield,
  sparkles,
  square,
  target,
  terminal,
  users,
  wrench,
  zap,
} as const;

export type IconName = keyof typeof ICONS;

/** Renders a bundled Lucide vector icon with crisp theme tinting. */
export function Icon(props: { name: IconName; size?: number; color?: string }) {
  const size = () => props.size ?? 15;
  return (
    <Image
      src={ICONS[props.name]}
      style={{
        width: size(),
        height: size(),
        objectFit: "contain",
        tintColor: props.color,
      }}
    />
  );
}
