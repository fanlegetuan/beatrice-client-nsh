import { resetIssueP1State, seedDemoIssueP1State } from "./teamP1/issueP1Store";
import { resetProjectFilesP1State, seedDemoProjectFilesP1State } from "./teamP1/projectFilesP1Store";
import { resetSpaceSettingsP1State, seedDemoSpaceSettingsP1State } from "./teamP1/spaceSettingsP1Store";

export {
  createSavedViewAction,
  deleteSavedViewAction,
  ganttZoomLevel,
  issueDeliverablesByIssue,
  issueDuplicatesByIssue,
  issueTimelineByIssue,
  loadIssueP1DetailsAction,
  loadSavedViewsAction,
  markIssueDuplicateAction,
  renameSavedViewAction,
  resolveOrReactTimelineComment,
  savedIssueViews,
  searchIssueTimelineAction,
  setIssueBlockedOnAction,
  updateSavedViewAction,
} from "./teamP1/issueP1Store";

export {
  addProjectResourceAction,
  loadProjectResourceFilesAction,
  loadProjectResourcesAction,
  mutateProjectSharedFileAction,
  projectDeletedFiles,
  projectFileHistory,
  projectFilesByResource,
  projectResourcesByProject,
  removeProjectResourceAction,
} from "./teamP1/projectFilesP1Store";

export {
  addVcsConnectionAction,
  bindSkillToEmployeeAction,
  createSpacePropertyAction,
  deletePropertyAction,
  employeeBoundSkillsById,
  employeeLocalSkillsById,
  employeeWorkspaceAccessById,
  employeeWorkspaceFiles,
  employeeWorkspacePreview,
  hydrateSpaceWakeupFromSettings,
  hydrateTeamDevicePrefsForAccount,
  loadEmployeeSkillsAction,
  loadSpaceSettingsP1Action,
  loadSpaceUsageOverviewAction,
  openEmployeeWorkspaceAction,
  previewAndJoinShareLinkAction,
  readEmployeeWorkspaceFileAction,
  removeVcsConnectionAction,
  resetSpaceNotificationPrefsLoadState,
  saveGuestProjectAccessAction,
  saveSpaceWakeupAction,
  saveTeamDevicePrefsAction,
  shareLinkPreviewResult,
  spaceCustomProperties,
  spaceNotificationPrefs,
  spaceNotificationPrefsError,
  spaceNotificationPrefsLoaded,
  spacePropertiesError,
  spaceUsageError,
  spaceUsageLoading,
  spaceUsageOverview,
  spaceUsageUpdatedAt,
  spaceVcsConnections,
  spaceWakeupConfig,
  spaceWakeupEnabled,
  spaceWakeupInstruction,
  teamDevicePrefs,
  toggleArchivePropertyAction,
  toggleEmployeeBoundSkillAction,
  toggleEmployeeLocalSkillAction,
  unbindSkillFromEmployeeAction,
  updateNotificationPrefAction,
  updateSpacePropertyAction,
  updateVcsNamespaceAction,
  type TeamDevicePreferences,
} from "./teamP1/spaceSettingsP1Store";

export function resetTeamP1State(): void {
  resetIssueP1State();
  resetProjectFilesP1State();
  resetSpaceSettingsP1State();
}

export function seedDemoTeamP1State(): void {
  resetTeamP1State();
  seedDemoIssueP1State();
  seedDemoProjectFilesP1State();
  seedDemoSpaceSettingsP1State();
}
