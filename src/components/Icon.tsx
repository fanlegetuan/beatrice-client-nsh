import { Image, View } from "nsh";

import archive from "../../assets/icons/archive.svg";
import arrowLeft from "../../assets/icons/arrow-left.svg";
import arrowUp from "../../assets/icons/arrow-up.svg";
import barChart3 from "../../assets/icons/bar-chart-3.svg";
import bookOpen from "../../assets/icons/book-open.svg";
import bot from "../../assets/icons/bot.svg";
import boxes from "../../assets/icons/boxes.svg";
import brain from "../../assets/icons/brain.svg";
import chartColumn from "../../assets/icons/chart-column.svg";
import check from "../../assets/icons/check.svg";
import chevronDown from "../../assets/icons/chevron-down.svg";
import chevronRight from "../../assets/icons/chevron-right.svg";
import circlePlus from "../../assets/icons/circle-plus.svg";
import circleUser from "../../assets/icons/circle-user.svg";
import command from "../../assets/icons/command.svg";
import fileCode from "../../assets/icons/file-code.svg";
import folderKanban from "../../assets/icons/folder-kanban.svg";
import folderOpen from "../../assets/icons/folder-open.svg";
import folderPlus from "../../assets/icons/folder-plus.svg";
import folderUp from "../../assets/icons/folder-up.svg";
import folder from "../../assets/icons/folder.svg";
import gauge from "../../assets/icons/gauge.svg";
import gitBranch from "../../assets/icons/git-branch.svg";
import gitCompare from "../../assets/icons/git-compare.svg";
import globe from "../../assets/icons/globe.svg";
import history from "../../assets/icons/history.svg";
import inbox from "../../assets/icons/inbox.svg";
import info from "../../assets/icons/info.svg";
import keyboard from "../../assets/icons/keyboard.svg";
import languages from "../../assets/icons/languages.svg";
import listTodo from "../../assets/icons/list-todo.svg";
import logOut from "../../assets/icons/log-out.svg";
import messageSquare from "../../assets/icons/message-square.svg";
import monitorSmartphone from "../../assets/icons/monitor-smartphone.svg";
import palette from "../../assets/icons/palette.svg";
import panelLeft from "../../assets/icons/panel-left.svg";
import panelRight from "../../assets/icons/panel-right.svg";
import paperclip from "../../assets/icons/paperclip.svg";
import pencil from "../../assets/icons/pencil.svg";
import pin from "../../assets/icons/pin.svg";
import play from "../../assets/icons/play.svg";
import plug from "../../assets/icons/plug.svg";
import plus from "../../assets/icons/plus.svg";
import refreshCw from "../../assets/icons/refresh-cw.svg";
import search from "../../assets/icons/search.svg";
import server from "../../assets/icons/server.svg";
import settings from "../../assets/icons/settings.svg";
import shield from "../../assets/icons/shield.svg";
import sliders from "../../assets/icons/sliders.svg";
import sparkles from "../../assets/icons/sparkles.svg";
import square from "../../assets/icons/square.svg";
import target from "../../assets/icons/target.svg";
import terminal from "../../assets/icons/terminal.svg";
import timer from "../../assets/icons/timer.svg";
import trash2 from "../../assets/icons/trash-2.svg";
import upload from "../../assets/icons/upload.svg";
import users from "../../assets/icons/users.svg";
import wrench from "../../assets/icons/wrench.svg";
import x from "../../assets/icons/x.svg";
import zap from "../../assets/icons/zap.svg";

const ICONS = {
  archive,
  "arrow-left": arrowLeft,
  "arrow-up": arrowUp,
  "bar-chart-3": barChart3,
  "book-open": bookOpen,
  bot,
  boxes,
  brain,
  "chart-column": chartColumn,
  check,
  "chevron-down": chevronDown,
  "chevron-right": chevronRight,
  "circle-plus": circlePlus,
  "circle-user": circleUser,
  command,
  "file-code": fileCode,
  "folder-kanban": folderKanban,
  "folder-open": folderOpen,
  "folder-plus": folderPlus,
  "folder-up": folderUp,
  folder,
  gauge,
  "git-branch": gitBranch,
  "git-compare": gitCompare,
  globe,
  history,
  inbox,
  info,
  keyboard,
  languages,
  "list-todo": listTodo,
  "log-out": logOut,
  "message-square": messageSquare,
  "monitor-smartphone": monitorSmartphone,
  palette,
  "panel-left": panelLeft,
  "panel-right": panelRight,
  paperclip,
  pencil,
  pin,
  play,
  plug,
  plus,
  "refresh-cw": refreshCw,
  search,
  server,
  settings,
  shield,
  sliders,
  sparkles,
  square,
  target,
  terminal,
  timer,
  "trash-2": trash2,
  upload,
  users,
  wrench,
  x,
  zap,
} as const;

export type IconName = keyof typeof ICONS;

/** Renders a bundled Lucide vector icon inside a fixed non-shrinking box with crisp theme tinting. */
export function Icon(props: { name: IconName; size?: number; color?: string }) {
  const size = () => props.size ?? 15;
  return (
    <View
      style={{
        width: size(),
        height: size(),
        flexShrink: 0,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Image
        src={ICONS[props.name]}
        style={{
          width: size(),
          height: size(),
          objectFit: "contain",
          tintColor: props.color,
        }}
      />
    </View>
  );
}
