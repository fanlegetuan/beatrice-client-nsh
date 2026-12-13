import { resetChatP2State, seedDemoChatP2State } from "./teamP2/chatP2Store";
import { resetIssuesInboxP2State, seedDemoIssuesInboxP2State } from "./teamP2/issuesInboxP2Store";
import { resetOrgSpaceP2State, seedDemoOrgSpaceP2State } from "./teamP2/orgSpaceP2Store";

export {
  activeChatDraftRestores,
  activeChatEventsRevision,
  activeChatForkAnchors,
  activeChatInteractions,
  activeChatPending,
  activeChatWakeups,
  chatUnreadBySpace,
  dismissChatDraftRestoreAction,
  loadChatP2StateAction,
  manageChatQueueAction,
  markAllSpaceChatsReadAction,
  mutateChatWakeupAction,
  pinnedChatEmployeeIds,
  regenerateChatQuickActionsAction,
  requestChatFileTicketAction,
  resolveChatForkAnchorAction,
  runChatCommandAction,
  spacePendingChats,
  togglePinChatEmployeeAction,
} from "./teamP2/chatP2Store";

export {
  activeBlobPreviewMeta,
  activeHandoffPreview,
  activePrDiffPreview,
  activeRunTranscript,
  archivedInboxCursor,
  archivedInboxItems,
  feedbackUpdatesList,
  inboxUnreadBySpace,
  inspectOrDeleteAttachmentAction,
  inspectTeamRunAction,
  issueChildDoneByIssue,
  issueChildrenGroups,
  issueReactionsByIssue,
  issueSnoozeByIssue,
  lastTriggerPreviewHint,
  loadAndAckFeedbackUpdatesAction,
  loadIssueP2ExtrasAction,
  loadPrDiffAction,
  manageInboxP2Action,
  mutateCommentP2Action,
  previewHandoffAndTriggersAction,
  snoozeIssueInboxAction,
  snoozedInboxItems,
  spaceRunUsageById,
  spaceRunsFeed,
  toggleIssueReactionAction,
  updateIssueChildDoneAction,
} from "./teamP2/issuesInboxP2Store";

export {
  activeAutopilotRunDetail,
  activeDraftSession,
  activeTemplateDetail,
  activeWorkflowBriefPreview,
  employeeDiskUsageById,
  employeeDraftSessions,
  employeeRevisionsById,
  employeeUsageById,
  goalMergeProtectionByGoal,
  guestSpacePreview,
  lastRotatedVcsSecret,
  manageEmployeeP2Action,
  manageGoalAndProjectP2Action,
  manageSquadSkillTemplateSpaceP2Action,
  myServerLocalSkills,
  ownerPrivateProjects,
  projectFileContentPreview,
  projectGitSizesByResource,
  projectSshBrowseEntries,
  projectSubscribedById,
  projectViewPrefs,
  serverProfile,
  spaceGuestProjectsCatalog,
  spaceShareLinks,
  spaceTemplateInstalls,
  squadMembersStatusById,
} from "./teamP2/orgSpaceP2Store";

export function resetTeamP2State(): void {
  resetChatP2State();
  resetIssuesInboxP2State();
  resetOrgSpaceP2State();
}

export function seedDemoTeamP2State(): void {
  resetTeamP2State();
  seedDemoChatP2State();
  seedDemoIssuesInboxP2State();
  seedDemoOrgSpaceP2State();
}
