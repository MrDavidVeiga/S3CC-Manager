import "./ui/icons.css";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { BUILD_ID } from "./build-info.js";
import noPreviewImage from "./no-preview.js";
import {
  buildProtectedFolderTree,
  protectedFolderTreeStates,
} from "./protected-tree.js";
import {
  buildDestinationTree,
  normalizeDestinationPath,
  visibleDestinationNodes,
} from "./destination-tree.js";
import { virtualRangeFor, VIRTUAL_OVERSCAN } from "./virtual-list.js";

const I18N = {
  en: {
    manager: "Organize",
    dashboard: "Cleanup",
    dashboardIntro: "What needs attention in your Mods: duplicates, conflicts, files the game ignores. Follow the recommendations or choose yourself, and move to quarantine without deleting anything.",
    dashboardEmpty: "Scan a Mods folder to see every package and its state.",
    dashboardColPackage: "Package",
    organizeColResources: "Resources",
    dashboardColFolder: "Folder",
    dashboardColType: "Type",
    dashboardColSize: "Size",
    dashboardColState: "State",
    dashboardQuarantine: "Move to Quarantine",
    dashboardSelected: "selected",
    dashboardFilterProblems: "Needs Attention",
    dashboardFilterAll: "All Packages",
    dashboardStateDuplicate: "Duplicate",
    dashboardStateCollision: "Destination Collision",
    reviewCollisionsInCleanup: "Review Collisions in Cleanup",
    dashboardStateConflict: "Conflict",
    dashboardStateUnreadable: "Unreadable",
    dashboardStateStore: "Encrypted Store",
    dashboardStateNotLoaded: "Not Loaded (Resource.cfg)",
    dashboardStateReview: "Needs Review",
    dashboardStateOk: "OK",
    dashboardSelectState: "Select All",
    recReasonSamePriority: "Same priority as {name}: which one wins is not guaranteed.",
    recReasonGameIgnores: "Loses to {name} where they overlap; its other resources still load.",
    recReasonGameUses: "The game uses this one where they overlap (higher priority than {name}).",
    recReasonKeeperNewest: "Newest version of this file.",
    dashboardLoadingTitle: "Game Loading and Resource.cfg",
    recReasonKeeperWinner: "Wins the conflict: higher load priority.",
    recReasonKeeperChosen: "Chosen by you.",
    recReasonKeeperFirst: "First copy by folder.",
    recReasonKeeperOrganized: "Already in its organized folder.",
    recReasonKeeperLoaded: "Loaded by the game with priority {priority}.",
    recReasonConflictReview: "Different mods change the same resources. Decide which one you want.",
    recReasonUnreadable: "Unreadable or damaged file.",
    recReasonStore: "Encrypted Store package. The game does not load it from Mods.",
    recReasonOverridden: "Fully covered by {name}, which loads with higher priority. The game never uses this file.",
    recReasonExtraCopy: "Extra copy. The copy in {folder} stays.",
    recReasonCollision: "A different file with this name already exists at the destination. Review which one stays.",
    recReasonKeepOne: "Kept so at least one copy of this package stays.",
    applyRecommendations: "Apply Recommendations",
    recommended: "Recommended",
    recReview: "Review",
    recRemove: "Remove",
    recKeep: "Keep",
    dashboardColAction: "Recommendation",
    dashboardSelectExtraCopies: "Select Extra Copies",
    confirmDashboardQuarantineTitle: "Move the selected packages to Quarantine?",
    dashboardKeepOne: "The selection includes every copy of {name}. Keep at least one copy.",
    dashboardPending: "Duplicates and conflicts are still being analyzed.",
    dashboardQuarantineBlocked: "Some selected packages cannot be quarantined",
    duplicates: "Duplicates",
    conflicts: "Conflicts",
    catalog: "Catalog",
    converter: "Converter",
    converterIntro: "Convert Sims3Pack files to .package or .world safely, separately or combined.",
    restore: "Restore",
    language: "Language:",
    chooseModsFolder: "Choose Mods Folder",
    noFolder: "No folder selected.",
    scanCcs: "Scan CCs",
    clearList: "Clear List",
    scanning: "Scanning packages…",
    progressStarting: "Preparing analysis…",
    progressScanning: "Scanning packages…",
    progressFingerprinting: "Fingerprinting packages…",
    progressIndexing: "Indexing resources…",
    progressComparing: "Comparing candidates…",
    progressCancelling: "Cancelling…",
    analyzeBefore: "Analyze before organizing",
    safetyMessage: "Packages are classified from their actual resources. Scanning only reads files: you can just browse your CC. Nothing moves until you review a plan and confirm it.",
    readOnlyStage: "Analyze first, preview every move, then organize.",
    packages: "Packages",
    classified: "Classified",
    mixed: "Mixed",
    needsReview: "Needs Review",
    invalid: "Invalid",
    unknown: "Unknown",
    chooseToBegin: "Choose a Mods folder to begin.",
    search: "Search by name, Instance ID or TGI",
    filter: "Filter",
    allStatuses: "All Statuses",
    pendingOrganization: "To Organize",
    selectPackage: "Select a package to see its classification.",
    detectedFrom: "Detected from",
    category: "Category",
    subCategory: "Subcategory",
    gender: "Gender",
    age: "Age",
    species: "Species",
    usageCategories: "Catalog Categories",
    suggestedDestination: "Suggested Destination",
    resources: "Resources",
    originalPath: "Current Path",
    warnings: "Review Notes",
    noDestination: "No automatic destination",
    outsidePackages: "Packages Outside Selected Root",
    noResults: "No packages match the current filters.",
    scanComplete: "Scan complete",
    scanFailed: "Scan failed",
    previewPlan: "Preview Plan",
    planning: "Building plan…",
    planFailed: "Plan failed",
    selectAllVisible: "Select All",
    selectNoneVisible: "Select None",
    selected: "Selected",
    organizationPlan: "Organization Plan",
    simulationOnly: "Preflight preview. Nothing moves until you choose Organize Selected.",
    readyToMove: "Ready",
    collisions: "Collisions",
    planCollisionsSkipped: "Collisions to Review",
    organizationResult: "Organization Result",
    organizedPackages: "packages organized",
    duplicatesPending: "identical duplicates pending review",
    collisionsPending: "collisions pending review",
    reviewDuplicates: "Review Duplicates",
    reviewCollisions: "Review Collisions",
    collisionReviewTitle: "Skipped Collisions",
    collisionReviewIntro: "These packages were left untouched because different files resolve to the same destination.",
    collisionReviewSafety: "No collided file was moved or overwritten.",
    duplicatesSkipped: "Duplicates to Review",
    duplicateSkipped: "Identical duplicate · review",
    moveToNotCategorized: "Keep in place",
    duplicateToReview: "Duplicate · keep in place",
    collisionToReview: "Collision · keep in place",
    blocked: "Blocked",
    foldersToCreate: "Folders",
    manifestPreview: "Restore Record Preview",
    reviewBeforeMove: "Review every change before organizing.",
    planNothingReadyCollisions: "Nothing here can be organized: every selected package collides with a different file at its destination, so all of them stay in place.",
    planNothingReady: "Nothing here can be organized: no selected package is ready to move.",
    close: "Close",
    cancel: "Cancel",
    cancelAnalysis: "Cancel",
    cancelling: "Cancelling…",
    cancelled: "Analysis cancelled",
    technicalDetails: "Show Technical Details",
    hideTechnicalDetails: "Hide Technical Details",
    previewLoading: "Loading thumbnail…",
    previewUnavailable: "No thumbnail available.",
    previewOpenLocation: "Click the thumbnail to open the package location.",
    technicalDetailsLoading: "Reading package resources…",
    technicalDetailsError: "Could not load technical details",
    showingResourceLimit: "Showing the first 500 resources",
    fileSha256: "File SHA-256",
    dbpfVersion: "DBPF version",
    compression: "Compression",
    diskSize: "Disk size",
    memorySize: "Memory size",
    payloadHash: "Payload SHA-256",
    resourceTechnicalDetails: "Resource details",
    meshInformation: "Mesh Information",
    meshHighestPolycount: "Highest visible polycount",
    meshHighestVertices: "Vertices at highest polycount",
    meshLods: "LOD polycounts",
    meshResources: "Mesh resources",
    meshTriangles: "Triangles",
    meshVertices: "Vertices",
    meshGroups: "Groups",
    meshShadow: "Shadow",
    meshUnknownLod: "Unknown LOD",
    meshNoData: "No supported GEOM/MLOD/MODL mesh data found.",
    meshWarnings: "Mesh analysis notes",
    cacheReused: "Cache reused",
    cacheUpdated: "Cache updated",
    restoreHistory: "Previous Organizations",
    restoreHistoryHint: "Records created when you organize. Choose one to preview undoing that organization.",
    refreshHistory: "Refresh",
    noRestoreHistory: "No previous organization records were found for this Mods folder.",
    invalidManifest: "Invalid record",
    manifestFiles: "files",
    differentRoot: "Different Mods root",
    cacheTitle: "Analysis Cache",
    cacheHint: "The analysis cache makes the next scans faster. Clear it if results look outdated; it is rebuilt on the next scan.",
    cacheNoData: "No cache information.",
    openCacheFolder: "Open Cache",
    clearCache: "Clear Cache",
    confirmClearCacheTitle: "Clear analysis cache?",
    confirmClearCacheMessage: "Only cached fingerprints will be deleted. Your packages and restore records will not be changed.",
    performanceDiagnostics: "Performance",
    scanTime: "Scan",
    totalTime: "Total",
    hashingTime: "Hashing",
    dbpfReadTime: "DBPF read",
    resourceDecodeTime: "Resource decode",
    comparisonTime: "Comparison",
    cacheEntries: "Cache entries",
    cacheSize: "Cache size",
    openPackageLocation: "Open Package Location",
    classificationReason: "Classification Evidence",
    classificationConfidence: "Classification Confidence",
    whyCategory: "Why this category?",
    whyTechnicalEvidence: "Technical Evidence",
    whyConfidence: "{confidence} confidence",
    whySummaryClassified: "{source} identifies this package as {category}. Confidence is {confidence} based on that evidence.",
    whySummaryClassifiedNoSource: "The scan classified this package as {category}. Confidence is {confidence} based on the evidence below.",
    whySummaryManual: "This destination comes from your saved manual review, not from automatic classification.",
    whySummaryMixed: "The evidence points to more than one possible category, so the Manager will not choose automatically.",
    whySummaryReview: "The available evidence is not strong or specific enough for automatic organization.",
    whySummaryUnknown: "The scan checked {checked}, but found no reliable category evidence.",
    whySummaryInvalid: "This package could not be read reliably enough to classify it. The scan checked {checked}.",
    whyCandidates: "Possible destinations: {destinations}",
    whyNextReview: "Categorize it manually in the Organizer or create a rule if this pattern repeats.",
    whyNextInvalid: "Check the file outside the Manager or leave it out of automatic organization.",
    whyCheckedResources: "{count} resources",
    whyCheckedNothing: "the package contents",
    whySourceManualReview: "Manual review",
    whySourceInternalCreator: "Internal creator metadata",
    whySourceInternalScriptIdentity: "Internal script identity",
    whySourceModName: "Internal mod name",
    whySourceModFolderCompanion: "Companion package in the same folder",
    whySourceNRaasInternal: "NRaas internal identity",
    whySourceStblSlider: "STBL slider evidence",
    creator: "Creator",
    modName: "Mod name",
    gameplayCategory: "Gameplay Category",
    confidenceHigh: "High",
    confidenceMedium: "Medium",
    confidenceLow: "Low",
    confidenceManual: "Manual",
    keptUncategorized: "Kept in place",
    manifestRoot: "Record Root",
    selectedRoot: "Selected Mods Root",
    rootMatch: "Roots match",
    rootMismatch: "Different Mods root — Restore blocked",
    intentionalOverride: "Intentional Override",
    markIntentional: "Mark Intentional",
    ignoreSession: "Ignore This Session",
    markIntentionalHelp: "Saved for this exact package pair (by SHA): the override is treated as intended and leaves the actionable conflict counts.",
    ignoreSessionHelp: "Hides this conflict only until the app closes; it will be shown again next session.",
    conflictMarkNoFileChange: "Neither option moves or deletes files or changes load order.",
    conflictCorrectionTitle: "Fix This Conflict",
    conflictCorrectionHelp: "Choose the package to keep using. It stays in Mods and in the load order; the other one is moved out of the way. Nothing is deleted.",
    keepThisOne: "Keep This One",
    keptThisOne: "Kept",
    conflictCorrectionDestination: "Where the Other Package Goes",
    conflictCorrectionQuarantine: "Quarantine (recommended, reversible)",
    conflictCorrectionQuarantineHelp: "Moved outside Packages with a manifest. Restore it any time from the Restore tab.",
    conflictCorrectionFolder: "Another Folder",
    conflictCorrectionFolderHelp: "Choose a folder outside Packages (or outside Mods) so it stops loading. The move is logged and can be undone from Structure.",
    conflictCorrectionChooseFolder: "Choose Folder…",
    conflictCorrectionNoFolder: "No folder chosen yet.",
    conflictCorrectionInsidePackages: "That folder is inside Packages, so the package could still load and conflict. Choose Quarantine or a folder outside Packages.",
    conflictCorrectionReview: "Review Correction",
    conflictCorrectionChooseKeep: "Choose which package to keep first.",
    conflictCorrectionInactive: "Correction is unavailable: at least one side is not loaded under the current Resource.cfg, so there is no active conflict to fix.",
    conflictCorrectionIdentical: "Correction is unavailable: the shared resources are identical, so neither side overrides the other.",
    conflictCorrectionProtected: "The package to move is in a protected folder ({folder}). Unprotect it first.",
    conflictCorrectionReadOnly: "Read-only mode: conflict correction cannot move files.",
    conflictCorrectionMultiple: "The package to move also appears in {count} other conflict(s); moving it affects those too.",
    confirmConflictCorrectionTitle: "Fix this conflict?",
    confirmConflictCorrectionMessage: "Keep: {keep}\nMove: {move}\nDestination: {destination}\nNothing is deleted. {reversible}",
    conflictCorrectionReversibleQuarantine: "Reversible from the Restore tab (quarantine history).",
    conflictCorrectionReversibleFolder: "Recorded in the manual-operation log; undo it from Structure.",
    conflictCorrectionConfirmAction: "Move the other package",
    conflictCorrectionDone: "Conflict fixed: kept {keep}, moved {move}.",
    conflictCorrectionFailed: "Conflict correction failed",
    applyRecommendationsHelp: "Apply Recommendations: selects the recommended removals for you — extra duplicate copies, conflict losers fully overridden by the winner, and invalid/unreadable packages — then moves them to Quarantine after confirmation.",
    dashboardQuarantineHelp: "Move to Quarantine: moves only the packages you selected yourself, after confirmation. Nothing is deleted.",
    clearMark: "Clear Mark",
    ignoredSession: "Ignored This Session",
    selectForQuarantine: "Select for Quarantine Preview",
    previewQuarantine: "Preview Quarantine",
    keepThisCopy: "Keep This Copy",
    keptCopy: "Kept",
    quarantineHint: "Choose the copy to keep. The others go to quarantine, never deleted, and can be restored from the Restore tab.",
    quarantinePreviewOnly: "Quarantine preflight — review the files and destination before moving.",
    quarantineRoot: "Quarantine Destination",
    quarantineReady: "Ready for Quarantine",
    executeQuarantine: "Move to Quarantine",
    confirmQuarantineTitle: "Move selected duplicates to Quarantine?",
    confirmQuarantineMessage: "Selected files will be moved outside Packages after a fresh SHA-256 preflight. No file is deleted or overwritten, and failures are rolled back.",
    quarantineComplete: "Quarantine completed",
    restoreQuarantine: "Restore Quarantine",
    confirmRestoreQuarantineTitle: "Restore quarantined packages?",
    confirmRestoreQuarantineMessage: "Quarantined packages will return to their original paths. Nothing is overwritten.",
    confirmRecoverQuarantineTitle: "Recover interrupted quarantine?",
    confirmRecoverQuarantineMessage: "The interrupted quarantine will be rolled back to its original paths. Nothing is overwritten.",
    quarantineRestored: "Quarantine restored",
    recoverQuarantine: "Recover interrupted Quarantine",
    quarantineRecovered: "Quarantine recovery completed",
    dependencySkippedLarge: "Large resource payloads skipped for safety",
    dependencyTruncated: "Result limit reached; findings are incomplete",
    manualReview: "Manual Review",
    manualDestination: "Approved destination",
    saveManualReview: "Save Review",
    clearManualReview: "Clear Review",
    manualReviewHint: "Use a folder such as Sliders\\Face or Gameplay\\Other. The decision is stored by SHA-256 and never changes the package.",
    manualReviewSaved: "Manual review saved",
    needsCategorization: "Needs Categorization",
    needsCategorizationSummary: "{count} package(s) can be categorized manually here.",
    categorizationBlockedSummary: "{count} excluded from this queue (already organized, invalid, outside Packages, protected, or covered by a rule).",
    categorizeSelected: "Organize Selected Manually ({count})",
    categorizePackage: "Organize Manually",
    selectForCategorization: "Select for Manual Categorization",
    manualCategorization: "Manual Organization",
    manualCategorizationHint: "Choose Existing folder or Create new folder. Suggestions are optional shortcuts. Selected packages will be moved after confirmation.",
    destinationSearch: "Search existing destinations, e.g. Hair\\Female",
    destinationSuggestions: "Suggestions from This Package",
    destinationChoices: "Existing Destinations",
    finalDestination: "Final destination: {destination}",
    finalDestinationHint: "The organization plan may compact folder depth if Resource.cfg requires it.",
    applyCategorization: "Review Manual Move",
    clearManualCategorization: "Clear Manual Categorization",
    categorizationReadOnly: "Read-only mode: manual categorization cannot be saved.",
    categorizationRulePrecedence: "A custom rule covers at least one selected package and takes precedence over manual categorization.",
    categorizationInvalidDestination: "Use a relative folder inside Packages without drive, leading slash, .. or invalid Windows characters.",
    categorizationSaved: "Moved {count} package(s) manually.",
    categorizationCleared: "Manual categorization cleared for {count} package(s).",
    categorizationFailures: "{count} package(s) could not be updated: {details}",
    manualBadge: "Manual",
    createNewFolderHint: "Type a relative path, e.g. Objects\\Vehicles\\Bicycles. The folder will be created under Packages when you move the selected packages, then protected automatically.",
    newFolderWillBeCreated: "New folder will be created: {destination}",
    manualMoveConfirmSummary: "{ready} ready to move · {already} already there · {collisions} collision(s) · {blocked} blocked. Destination: {destination}.",
    manualMoveProtected: "After a successful move, the exact destination folder will be added to protected folders.",
    manualMoveProtectedDone: "Destination folder protected: {folders}.",
    confirmManualMove: "Move Selected Packages",
    manualMoveNoReady: "No selected package can be moved to this destination.",
    clearSelection: "Clear Selection",
    navigationFailed: "Could not open location",
    savedIntentionalOverride: "Saved Intentional Override",
    auditReport: "Audit Report",
    auditReportHint: "Export classifications, duplicate findings, conflicts and review decisions.",
    exportAuditReport: "Export Report",
    exportingAuditReport: "Exporting report…",
    auditReportSaved: "Audit report saved",
    auditReportFailed: "Audit export failed",
    openReportFolder: "Open Reports",
    reportNotAnalyzed: "Not analyzed",
    analysisQueued: "Waiting for the previous analysis…",
    analysisStatusLabel: "Analysis status",
    analysisStatus_not_run: "Not executed",
    analysisStatus_running: "In progress",
    analysisStatus_queued: "Queued",
    analysisStatus_completed: "Completed",
    analysisStatus_cancelled: "Cancelled",
    analysisStatus_failed: "Failed",
    analysisStatus_cleared: "Cleared from list",
    analysisErrorLabel: "Analysis error",
    reportGeneratedAt: "Generated at",
    reportDecision: "Review decision",
    confirmRemoveEmptyTitle: "Remove empty folder?",
    confirmRemoveEmptyMessage: "Only this empty folder tree will be removed. No package file will be deleted. OS junk files (desktop.ini, Thumbs.db, .DS_Store) inside it may also be removed.",
    removeEmptyFolderAction: "Remove Empty Folder",
    structure: "Structure",
    structureIntro: "Create folders, move files or folders, and rename folders inside the selected Mods root.",
    structureUp: "Up",
    createFolder: "Create Folder",
    moveSelected: "Move Selected",
    renameFolder: "Rename Folder",
    currentFolder: "Current Folder",
    structureChooseRoot: "Choose a Mods folder to manage its structure.",
    selectStructureItem: "Select a file or folder.",
    targetFolder: "Target Folder",
    newFolderPath: "New Folder Path",
    newFolderPathHint: "You can create nested folders, for example: Creator\\Hair\\Female.",
    newFolderName: "New Folder Name",
    createFolderTitle: "Create Folder",
    renameFolderTitle: "Rename Folder",
    moveTitle: "Move Item",
    createFolderMessage: "The folder will be created inside the current folder. Nested paths are allowed.",
    renameFolderMessage: "Rename the selected folder. Existing destinations are never overwritten.",
    moveMessage: "Choose another folder inside the selected Mods root. Existing destinations are never overwritten.",
    fileType: "File",
    folderType: "Folder",
    itemType: "Type",
    structureSize: "Size",
    structurePath: "Path",
    structureComplete: "Structure updated",
    structureFailed: "Structure operation failed",
    structureNoItems: "This folder is empty.",
    openStructureLocation: "Open Location",
    manualOperations: "Manual Structure Operations",
    tools: "Tools",
    toolsIntro: "Organization rules, Sims3Pack conversion and the analysis cache.",
    profilesRules: "Profiles",
    healthResourceCfg: "Health",
    snapshotsCompare: "Snapshots & Compare",
    inboxNewCc: "Inbox",
    technicalLab: "Technical",
    operationHistory: "History",
    createRule: "Create Rule",
    createRuleFromPackage: "Create a Rule from This Package",
    ruleFromPackageTitle: "Create a Rule from This Package",
    ruleSendMatchingTo: "Send Packages Like This To",
    ruleWhenMatches: "Apply to Packages That Have:",
    protectedChecklistEmpty: "Scan your Mods folder to see folders you can protect.",
    recommended: "recommended",
    reviewDetailsTitle: "Needs Review",
    reviewDetailsIntro: "The Manager could not decide a category for this package. Send it to Manager Review and decide there, or categorize it yourself in Organize.",
    reviewReasonGeneric: "The package does not match a single clear category.",
    reviewDetailsOutside: "This package is in Overrides (outside Packages) and is likely fine where it is. Review it yourself if you are unsure; the Manager will not move it.",
    sendToReview: "Send to Manager Review",
    reviewSentNotice: "Sent to Manager Review: {name}",
    reviewNotMovedNotice: "{name} stays where it is; it is outside the folders the Manager organizes.",
    reorganizeTitle: "Organize again?",
    reorganizeMessage: "The quarantine freed {packages} package(s) in Manager Review and emptied {folders} folder(s). Scan again and organize what can now be placed? You will see the plan before anything moves.",
    reorganizeAction: "Organize Again",
    planToReview: "To Manager Review",
    goesToReview: "Goes to Manager Review",
    busyPlanTitle: "Preparing the plan…",
    busyPlanMessage: "Checking where each selected package will go.",
    busyOrganizingTitle: "Organizing packages…",
    busyOrganizingMessage: "Moving files and saving the restore manifest. Do not close the Manager.",
    busyQuarantineTitle: "Working on quarantine…",
    busyQuarantineMessage: "Checking and moving the selected packages.",
    busyRestoreTitle: "Restoring…",
    busyRestoreMessage: "Putting files back where they were.",
    busyHealthTitle: "Checking Resource.cfg…",
    busyHealthMessage: "Reading which packages the game will load.",
    healthIntro: "Shows how the game will load your Mods folder according to Resource.cfg. Problems found lists only load/read issues; empty folders are separate housekeeping below.",
    healthNoFindings: "No problems found. The game loads every package.",
    showFullLoadOrder: "Show Every Package in Load Order ({count})",
    loadOrderTitle: "Load Order",
    loadOrderSummary: "Every package in the selected root, highest Resource.cfg priority first.",
    loadOrderSearch: "Search by path",
    loadOrderAll: "All Packages",
    loadOrderCovered: "Loaded by the Game",
    loadOrderNotCovered: "Not covered",
    loadOrderAllPriorities: "All Priorities",
    loadOrderCount: "{count} of {total} packages",
    healthOutsideGroup: "{count} package(s) outside the selected root in {folder}. The Manager will not move them.",
    healthUnreadableGroup: "{count} unreadable package(s) in {folder}.",
    healthLoading: "Checking…",
    healthGameLoads: "Loaded by the Game",
    healthPriority: "Priority",
    healthRulePackages: "{count} packages · line {line}",
    healthAdvancedCfg: "Resource.cfg uses advanced directives; the order shown may not be exact.",
    healthNotLoadedDetail: "The game will not load this package: no Resource.cfg line covers its folder.",
    healthUncoveredGroup: "{count} package(s) in {folder} are not loaded: no Resource.cfg line covers this folder/depth.",
    healthUncoveredRoot: "Mods root",
    healthUncoveredExamples: "Example paths",
    healthAddToResourceCfg: "Add to Resource.cfg",
    healthMoveToPackages: "Move Into Packages",
    healthContentPatchDetail: "EA Store content patch in the wrong place. It belongs in Documents\\Electronic Arts\\The Sims 3\\ContentPatch\\, not in Mods, so it is not counted as a conflict.",
    healthMoveToContentPatch: "Move to ContentPatch Folder",
    healthContentPatchStat: "ContentPatch in Mods",
    confirmContentPatchTitle: "Move ContentPatch.package?",
    confirmContentPatchMessage: "{source} will move to {destination}. The ContentPatch folder will be created if it does not exist. Nothing will be overwritten.",
    confirmContentPatchIdenticalMessage: "An identical ContentPatch.package ({size}) is already at {destination}. Only the copy in Mods ({source}) will be removed; the destination file stays.",
    confirmContentPatchReplaceMessage: "A different ContentPatch.package already exists at {destination} ({destinationSize}, {destinationDate}). It will be backed up beside it first, then replaced by {source} ({sourceSize}, {sourceDate}).",
    contentPatchMovedNotice: "ContentPatch.package moved to the ContentPatch folder.",
    notEligibleContentPatch: "EA Store content patch: use Cleanup > Problems Found to move it to the ContentPatch folder.",
    healthCfgFixUnavailable: "Resource.cfg edit unavailable: {reason}",
    healthMoveUnavailable: "Move unavailable: {reason}",
    healthFixReason_missing_cfg: "no Resource.cfg was found.",
    healthFixReason_advanced_cfg: "Resource.cfg uses advanced Scan/Select/End/StopScan directives.",
    healthFixReason_too_deep: "packages are nested deeper than 12 folder levels.",
    healthFixReason_no_new_patterns: "the needed patterns already exist.",
    healthFixReason_root_files: "packages are directly in the root.",
    healthFixReason_standard_folder: "Packages/Overrides stay where they are; add deeper Resource.cfg lines instead.",
    healthFixReason_outside_root: "the folder is outside the selected root.",
    healthFixReason_protected: "the folder is protected.",
    healthFixReason_collisions: "{count} collision(s) at the destination, for example {example}.",
    healthFixReason_read_only: "the Manager is in read-only mode.",
    confirmAddResourceCfgTitle: "Add folder to Resource.cfg?",
    confirmAddResourceCfgMessage: "These exact lines will be appended to Resource.cfg. A timestamped backup will be created beside it first:\n\n{lines}",
    confirmMoveUncoveredTitle: "Move folder into Packages?",
    confirmMoveUncoveredMessage: "{count} package(s) in {folder} will move to {destination}. Nothing will be overwritten; collisions block the move.",
    healthUnreadableDetail: "Could not be read (damaged or encrypted EA Store file).",
    healthOutsideDetail: "Outside Mods\\Packages: the Manager will not move it.",
    healthEmptyFolderDetail: "Empty folder tree",
    healthEmptyFolderProtected: "Protected folder — kept",
    healthEmptyFoldersHint: "Housekeeping only: these folders do not affect game loading. Nested empty folders are grouped under their top folder.",
    healthEmptyFoldersNone: "No empty folders.",
    healthEmptyFoldersProtectedCount: "{count} protected empty folder(s) will be kept.",
    removeAllEmptyFolders: "Remove All Empty Folders",
    healthEmptyRemoved: "{count} empty folder(s) removed.",
    healthEmptyNoneRemoved: "No empty folder was removed. Protected or no longer empty folders were kept.",
    confirmRemoveEmptyFoldersTitle: "Remove all empty folders?",
    confirmRemoveEmptyFoldersMessage: "{count} empty folder tree(s) will be removed. No package file will be deleted. OS junk files (desktop.ini, Thumbs.db, .DS_Store) inside them may also be removed. Protected folders are kept.",
    protectedPackage: "Stays in place: inside the protected folder {folder}.",
    ruleSendsTo: "Custom rule {rule} sends it to {destination}.",
    protectedStatus: "Protected",
    storeOutsidePackages: "Store lot/world, outside Packages",
    protectedCount: "Protects {count} packages from the last scan",
    ruleMatchCount: "matches {count} packages",
    protectedOutsideRoot: "Choose a folder inside the selected Mods folder.",
    chooseEllipsis: "Choose…",
    organizationTools: "Organization",
    protectedFoldersHint: "Packages inside these folders stay where they are when you organize. A name like NRaas protects that folder wherever it is inside Mods.",
    advancedOptions: "Advanced Options",
    saveSettings: "Save",
    quarantineHistory: "Packages in Quarantine",
    quarantineHistoryHint: "Packages removed by Cleanup. Bring them back to their original place or finish an interrupted move.",
    noQuarantineHistory: "Nothing has been sent to quarantine yet.",
    quarantineStatusComplete: "In quarantine",
    quarantineStatusRestored: "Restored",
    quarantineStatusInterrupted: "Interrupted",
    quarantineStatusRolledBack: "Cancelled, nothing moved",
    restoreRecordAction: "Restore",
    deleteHistoryRecord: "Delete Record",
    confirmDeleteRestoreRecordTitle: "Delete this organization record?",
    confirmDeleteRestoreRecordMessage: "Only this history record will be deleted. Your packages and files stay where they are, but this organization can no longer be undone through the Manager.",
    confirmDeleteQuarantineRecordTitle: "Delete this quarantine record?",
    confirmDeleteQuarantineRecordMessage: "Only this history record will be deleted. The packages will remain in the quarantine folder, but the Manager will no longer list or restore them from this screen.",
    deleteRecordUnavailableInterrupted: "This record is needed to recover an interrupted operation.",
    deletingHistoryRecord: "Deleting history record…",
    historyRecordDeleted: "History record deleted",
    restoreStatusComplete: "Completed",
    restoreStatusRestored: "Restored",
    restoreStatusRolledBack: "Rolled back",
    restoreStatusPending: "Pending",
    restoreStatusInterrupted: "Interrupted",
    toolsHelp_profiles: "Choose where specific packages should go. Rules come before automatic categories.",
    toolsHelp_technical: "Turns .Sims3Pack files into .package or .world files with readable names.",
    compressTools: "Compress",
    toolsHelp_compress: "Compress stored resources with RefPack, like s3pe and the Splitter.",
    technicalTools: "Technical",
    toolsHelp_snapshots: "Capture the Mods folder state and compare what changed later.",
    toolsHelp_inbox: "Analyze new CC before it enters Mods, then import it safely.",
    toolsHelp_techsearch: "Search by type, group, instance or SHA, compare packages and inspect dependencies.",
    toolsHelp_mesh: "Inspect mesh polycount by LOD and find heavy meshes without a light LOD, read-only.",
    meshAnalyzer: "Mesh Analyzer",
    meshAnalyzerHint: "Read-only polycount analysis of every package with GEOM/MLOD/MODL meshes, heaviest first. Nothing is modified.",
    meshAnalyze: "Analyze Meshes",
    meshSortWeight: "Sort by weight",
    meshSortName: "Sort by name",
    meshHeavyNoLowLod: "Heavy, no low LOD",
    meshMorphs: "Morphs",
    meshBones: "Bones",
    meshUvChannels: "UV channels",
    meshNoResults: "No mesh analysis yet. Choose Analyze Meshes.",
    meshSummary: "{withMeshes} of {scanned} packages have meshes · {heavy} heavy without a low LOD",
    snapshotHint: "Capture the Mods folder state and compare later what was added, removed, modified or moved.",
    inboxHint: "Analyze newly downloaded CC before it enters Mods. Import copies to Packages/New CC, never overwrites and writes a manifest.",
    noSnapshots: "No snapshots yet for this Mods folder.",
    packagesWord: "packages",
    duplicateInMods: "Already in Mods (identical file)",
    conflictInMods: "Shares changed resources with Mods (possible conflict)",
    importDone: "Imported {count} package(s) to Packages/New CC.",
    addTag: "Add",
    tagPlaceholder: "New tag",
    removeTag: "Remove tag",
    destinationPrefixExample: "e.g. CC\\2026",
    customRulesHint: "Optional. Use a rule only when you want certain packages to go somewhere other than the automatic destination \u2014 for example, hair whose name contains a creator's name, sent to Hair\\Favorites. A package must match every filled field; empty fields are ignored. Rules also work for packages the scan could not classify. Rule name is only an optional label to identify the rule.",
    ruleDetected: "Detected Resource",
    ruleDestinationExample: "e.g. Hair\\Favorites",
    existingFolder: "Existing Folder",
    createNewFolder: "Create New Folder",
    ruleDestinationNewExample: "e.g. Creator\\Hair\\Favorites",
    ruleDestinationNewHint: "The folder will be created under Packages when this rule moves packages; saving the rule does not create it yet.",
    ruleDestinationChooseExisting: "Choose an existing destination, or switch to Create new folder.",
    ruleDestinationRequired: "Choose or type a destination folder.",
    ruleCategoryExample: "e.g. Hair",
    ruleSubcategoryExample: "e.g. Facial Hair",
    protectedFoldersTitle: "Don't Move These Folders",
    protectedFoldersManage: "Manage",
    protectedFoldersButton: "Manage Protected Folders",
    protectedFoldersNone: "No folders protected yet",
    protectedFoldersMore: "+{count} more",
    expandAll: "Expand All",
    collapseAll: "Collapse All",
    expandFolder: "Expand {folder}",
    collapseFolder: "Collapse {folder}",
    protectedTreeCount: "{count} packages",
    protectedTreeCountOne: "1 package",
    protectedTreeDirectCount: "{count} here",
    protectedTreeInherited: "inherited",
    protectedTreeByName: "by name",
    protectedTreeNotInScan: "not in scan",
    protectedTreeNoMatches: "No folders match your search.",
    protectFolder: "Protect {folder} and everything inside it",
    unprotectFolder: "Stop protecting {folder}",
    protectedByAncestor: "Protected by {folder}. Uncheck that folder to remove this protection.",
    protectedByName: "Protected by the name {name}, wherever it appears inside Mods.",
    partiallyProtectedFolder: "Some folders inside are protected. Check to protect {folder} entirely.",
    protectedPackagesCount: "{count} packages protected",
    protectedPackagesCountOne: "1 package protected",
    emptyRules: "No custom rules yet.",
    cacheSummary: "{count} packages cached · {size}",
    workspaceSettings: "Workspace Settings",
    readOnlyMode: "Read-Only Mode",
    activeProfile: "Active Profile",
    profileName: "Profile Name",
    addProfile: "Add Profile",
    destinationPrefix: "Destination Prefix",
    saveProfile: "Save Profile",
    deleteProfile: "Delete Profile",
    confirmDeleteProfileTitle: "Delete this profile?",
    confirmDeleteProfileMessage: "Its custom rules and protected folders will be deleted with it. Packages are not changed.",
    confirmDeleteRuleTitle: "Remove this rule?",
    confirmDeleteRuleMessage: "The custom rule will be removed. Packages are not changed.",
    deleteRule: "Remove Rule",
    confirmImportTitle: "Import selected packages?",
    confirmImportMessage: "Selected packages will be imported according to the preview. Nothing is overwritten.",
    protectedFolders: "Protected Folders",
    chooseProtectedFolder: "Choose a Folder to Protect",
    customRules: "Custom Rules",
    add: "Add",
    ruleName: "Rule Name",
    ruleNameExample: "e.g. Creator hair",
    nameContains: "Name Contains",
    pathContains: "Path Contains",
    destination: "Destination",
    addRule: "Add Rule",
    anyCategory: "Any Category",
    anySubCategory: "Any Subcategory",
    anyDetected: "Any Detected Resource",
    ruleMatches: "packages match",
    ruleShadowed: "already captured by an earlier rule",
    ruleCatchAll: "No criteria: this rule matches every classified package.",
    ruleCatchAllConfirm: "This rule has no criteria and will match every classified package. Save it anyway?",
    editRule: "Edit",
    saveRule: "Save Rule",
    cancelEdit: "Cancel",
    moveRuleUp: "Move Up (Higher Priority)",
    moveRuleDown: "Move Down (Lower Priority)",
    analyzeHealth: "Analyze Again",
    resourceCfgViewer: "Resource.cfg and Load Order",
    healthFindings: "Problems Found",
    createSnapshot: "Create Snapshot",
    snapshots: "Snapshots",
    compareFolders: "Compare Two Mods Folders",
    chooseFolder: "Choose Folder",
    compare: "Compare",
    chooseInbox: "Choose Inbox Folder",
    analyzeInbox: "Analyze Inbox",
    previewImport: "Preview Import",
    importNewCc: "Import to New CC",
    packageMetadata: "Package Metadata",
    tags: "Tags",
    saveMetadata: "Save Metadata",
    advancedSearch: "Advanced Technical Search",
    searchAction: "Search",
    sideBySideCompare: "Side-by-side Package Compare",
    analyzeDependencies: "Analyze Dependencies",
    beforeAfterTree: "Before → After",
    undoLast: "Undo Last",
    emptyFolders: "Empty Folders",
    uncoveredPackages: "Not Covered by Resource.cfg",
    outsidePackages: "Packages Outside Selected Root",
    readablePackages: "Readable Packages",
    loadOrderViewer: "Load Order",
    snapshotCreated: "Snapshot created",
    snapshotCompare: "Compare to current",
    addedFiles: "Added",
    removedFiles: "Removed",
    modifiedFiles: "Modified",
    movedFiles: "Moved",
    inboxSource: "Inbox source",
    noInbox: "No Inbox folder selected.",
    importReady: "Import preview ready",
    technicalSearchHelp: "Use type:, group:, instance:, sha: or free text.",
    dependenciesConservative: "Only exact embedded TGI references in known reference-bearing resources are reported.",
    readOnlyEnabled: "Read-only mode enabled",
    readOnlyDisabled: "Read-only mode disabled",
    profileSaved: "Profile saved",
    metadataSaved: "Metadata saved",
    exportSaved: "Export saved",
    noData: "No data.",
    removeEmptyFolder: "Remove Empty Folder",

    organizeSelected: "Organize Selected",
    alreadyOrganized: "Already Organized",
    collisionSame: "Same File Exists",
    collisionDifferent: "Different File Exists",
    current: "Current",
    proposed: "Proposed",
    noFoldersNeeded: "No new folders are needed.",
    selectedEligible: "eligible selected",
    selectedManual: "manual selected",
    notEligible: "Not eligible for automatic organization",
    notEligibleInvalid: "Not eligible: invalid or unreadable package.",
    notEligibleOutside: "Not eligible: outside Mods\\Packages.",
    notEligibleMixed: "Not eligible: mixed content needs manual review.",
    notEligibleNeedsReview: "Not eligible: needs review before automatic organization.",
    notEligibleUnknown: "Not eligible: could not be classified.",
    notEligibleConfidence: "Not eligible: classification confidence is not high.",
    notEligibleNoDestination: "Not eligible: no destination was determined.",
    executing: "Organizing selected packages…",
    executionComplete: "Organization completed",
    executionNoChanges: "Nothing needed to be moved",
    executionRolledBack: "Organization failed and was rolled back",
    confirmOrganizeTitle: "Organize selected packages?",
    confirmOrganizeMessage: "A restore record will be saved before any move. Files will never overwrite existing destinations.",
    restoreIntro: "Choose a previous organization record to preview exactly what will be undone before changing files.",
    chooseManifest: "Choose Restore Record",
    noManifest: "No restore record selected.",
    previewRestore: "Preview Restore",
    restorePreviewSummary: "Restore Preview",
    restorePreviewSafety: "Review every change before restoring. Nothing is overwritten.",
    executeRestore: "Restore Structure",
    tracked: "Tracked",
    readyToRestore: "Ready",
    newFiles: "New Files",
    restorePreviewing: "Analyzing restore record…",
    restoreReady: "Restore preview ready",
    restoreFailed: "Restore failed",
    restoring: "Restoring previous structure…",
    restoreComplete: "Restore completed",
    confirmRestoreTitle: "Restore previous structure?",
    confirmRestoreMessage: "Tracked files will return to their original paths. Files added later will be moved to Not Categorized. Nothing is overwritten.",
    confirmRestoreQuarantineTitle: "Restore from quarantine?",
    confirmRestoreQuarantineMessage: "The packages in this quarantine move back to where they were. Nothing is overwritten.",
    confirmRecoverTitle: "Finish this move?",
    confirmRecoverMessage: "This completes an interrupted quarantine move. You can still restore it afterwards.",
    alreadyRestored: "Already restored",
    readyNew: "New → Not Categorized",
    alreadyUncategorized: "Already Not Categorized",
    changed: "Changed",
    missing: "Missing",
    ambiguous: "Ambiguous",
    duplicatesIntro: "Find true duplicates and distinguish them from related CC variants without deleting anything.",
    analyzeDuplicates: "Reanalyze Duplicates",
    analyzingDuplicates: "Analyzing package fingerprints…",
    duplicatesReady: "Duplicate analysis complete",
    duplicatesFailed: "Duplicate analysis failed",
    duplicateSearch: "Search by name, Instance ID or TGI",
    allDuplicateTypes: "All Findings",
    exactDuplicate: "Exact Duplicate",
    contentDuplicate: "Content Duplicate",
    retexture: "Retexture",
    recategorizedVariant: "Recategorized Variant",
    relatedVariant: "Related Variant",
    exactGroups: "Exact Groups",
    contentGroups: "Content Groups",
    retextures: "Retextures",
    relatedVariants: "Related Variants",
    analyzeDuplicatesToBegin: "Analyze the selected Mods folder to find duplicate relationships.",
    selectDuplicateFinding: "Select a finding to see why it was detected.",
    duplicateDetailsTitle: "Duplicate Details",
    duplicateDetailsIntro: "Compare the detected files, previews and evidence before taking any action.",
    duplicateDetailsSafety: "No file is changed while reviewing duplicate details.",
    conflictDetailsTitle: "Conflict Details",
    conflictDetailsIntro: "Compare both packages, previews and resource evidence before deciding how to handle an overlap.",
    conflictDetailsSafety: "Reviewing a conflict does not change either package.",
    openLocation: "Open Location",
    contentType: "Content Type",
    contentSource: "Source",
    fileSize: "File Size",
    scriptedContent: "Scripted",
    yes: "Yes",
    no: "No",
    duplicateMembers: "Files in This Group",
    duplicateReason: "Why it was flagged",
    fileHash: "File SHA-256",
    normalizedFingerprint: "Normalized Fingerprint",
    resourceCount: "Resource Count",
    sharedResources: "Shared Resources",
    identicalTgiPayloads: "Same TGI + Same Payload",
    changedSameTgi: "Same TGI + Different Payload",
    sharedStructural: "Shared Structural Resources",
    changedTextures: "Changed Textures/Materials",
    changedCatalog: "Changed Catalog Resources",
    evidence: "Evidence",
    exactExplanation: "The entire .package file has the same SHA-256. These files are byte-for-byte identical.",
    contentExplanation: "The package containers differ, but the normalized set of TGI keys and decompressed resource payload hashes is identical.",
    retextureExplanation: "Structural resources match while texture/material content differs. This is a related visual variant, not a duplicate to delete.",
    recategorizedExplanation: "Substantive non-catalog content matches while catalog resources differ. This is a recategorized variant, not a duplicate to delete.",
    relatedExplanation: "Structural resources match, but the remaining package content differs. It is related content and requires user review.",
    unreadablePackages: "Unreadable Packages",
    variantAnalysisTruncated: "Variant relation list was limited for performance.",
    noDuplicateFindings: "No findings match the current search and filter.",
    duplicatesNext: "Duplicate analysis is read-only. Confirmed duplicates may be moved to reversible Quarantine; nothing is deleted automatically.",
    conflictsIntro: "Compare shared TGIs by decompressed payload and classify the impact instead of treating every overlap as a conflict.",
    analyzeConflicts: "Reanalyze Conflicts",
    analyzingConflicts: "Analyzing shared resources…",
    conflictsReady: "Conflict analysis complete",
    conflictsFailed: "Conflict analysis failed",
    conflictSearch: "Search conflict findings…",
    allConflictTypes: "All Findings",
    conflictNeedsReview: "Needs Review",
    conflictOutsideLoad: "Outside Loading Rules",
    conflictInactiveOverlap: "Inactive Resource Overlap",
    conflictInactiveExplanation: "At least one package is outside the current Resource.cfg loading rules. This overlap is not an active in-game conflict with the current folder layout. Moving the files into a loaded folder could change that.",
    conflictInactiveCount: "Not Loaded Together",
    conflictDifferentResources: "Different Resources",
    conflictIdenticalResources: "Identical Resources",
    conflictEvidenceLimited: "The visible resources are a sample; totals include all shared resources.",
    conflictPreviewUnavailable: "No preview available",
    sharedIdentical: "Shared Identical",
    visualOverride: "Visual Override",
    catalogOverride: "Catalog Override",
    gameplayOverride: "Gameplay Override",
    scriptConflict: "Script Conflict",
    textOverride: "Text Override",
    potentialConflict: "Potential Conflict",
    casMorphOverlap: "CAS Morph Overlap",
    conflictCasMorphExplanation: "Both packages contain different CAS morph data with the same Type, Group and Instance. This requires review, but does not alone prove that either mod is broken.",
    mixedOverride: "Mixed Override",
    packagePairs: "Package Pairs",
    realOverrides: "Needs Review",
    scriptConflicts: "Script",
    potentialConflicts: "Potential",
    analyzeConflictsToBegin: "Analyze the selected Mods folder to inspect shared resources.",
    selectConflictFinding: "Select a finding to inspect its resource evidence.",
    conflictReason: "Why it was classified",
    conflictSamePayloadExplanation: "These packages share one or more TGIs with byte-identical decompressed payloads. This is shared content, not a conflict.",
    conflictVisualExplanation: "The same visual resource TGI exists in both packages but its decompressed payload differs. This is a visual override relationship.",
    conflictCatalogExplanation: "The same catalog resource TGI exists in both packages but its payload differs. Catalog behavior or categorization may be overridden.",
    conflictGameplayExplanation: "The same gameplay tuning TGI exists in both packages but its payload differs. Load order may change gameplay behavior.",
    conflictScriptExplanation: "The same script assembly TGI exists in both packages with a different payload. This is a high-risk script collision.",
    scriptTouchConflict: "Script Incompatibility",
    scriptFamilyCoexistence: "Same Mod Family",
    storeFamilyCoexistence: "The Sims 3 Store",
    conflictStoreFamilyExplanation: "Both packages belong to The Sims 3 Store. Store packages embed shared resources (fixes, strings, textures) and sets, venues and worlds embed the loose items, so shared TGIs are coexistence by design, resolved by load order. This is an informational note, not a conflict.",
    conflictScriptFamilyExplanation: "These script mods share a substantial library and belong to the same mod family, designed to coexist. This is an informational note, not an incompatibility: the shared touches below are shown only for reference.",
    scriptRiskCoexistence: "Coexistence, informational",
    conflictScriptTouchExplanation: "These script mods touch the same game class, method or interaction without sharing a resource. This is graded evidence of possible interference, not proof of incompatibility: both scripts can still load and coexist.",
    scriptRiskCollision: "Collision likely",
    scriptRiskInterference: "Interference likely",
    scriptRiskPossible: "Possible, review",
    scriptEvidenceTitle: "Script evidence",
    scriptEvidenceNote: "Static analysis only: no mod code was executed. Load order does not necessarily resolve script interference.",
    scriptPureBadge: "Pure script",
    scriptOpDefinesType: "defines this class",
    scriptOpAssembly: "same assembly name",
    scriptOpRedefinesVanilla: "replaces a vanilla assembly (core mod)",
    scriptOpWritesStatic: "writes this static field",
    scriptOpReadsStatic: "reads this static field",
    scriptOpWritesField: "writes this field",
    scriptOpCalls: "calls this method",
    scriptOpConstructs: "constructs this type",
    scriptOpReferences: "touches this class",
    scriptOpAddsInteraction: "adds interactions here",
    scriptOpRemovesInteraction: "removes interactions here",
    scriptOpDefinesInteraction: "defines this interaction",
    scriptOpSubscribes: "listens to this event",
    scriptOpDefinesLogical: "declares this identity",
    scriptEvidenceSameDefinedType: "Both define the same class",
    scriptEvidenceSharedDefinedType: "Shared library class in both",
    scriptEvidenceFamilyCoexistence: "Same mod family: shared library, designed to coexist",
    scriptEvidenceCoreModCollision: "Both are core mods replacing vanilla assemblies",
    scriptEvidenceSameAssembly: "Same assembly name, different code",
    scriptEvidenceSameLogical: "Same declared identity",
    scriptEvidenceStaticWrite: "Both write the same static field",
    scriptEvidenceStaticWriteRead: "One writes, the other reads the same static field",
    scriptEvidenceInteractionRemovedAdded: "One removes interactions the other adds to",
    scriptEvidenceInteractionBothRemoved: "Both remove interactions from the same object",
    scriptEvidenceSameInteractionDef: "Both define the same interaction",
    scriptEvidenceSharedFieldWrite: "Both write the same field",
    scriptEvidenceSameMethod: "Both call the same game method",
    scriptEvidenceSameEvent: "Both listen to the same event",
    scriptEvidenceSameClass: "Both touch the same game class",
    scriptOpModifiesVanilla: "core mod altered this vanilla method",
    scriptOpAddsVanilla: "core mod adds this method to a vanilla class",
    scriptOpRemovesVanilla: "core mod removes this vanilla method",
    scriptOpOverrides: "overrides this vanilla method",
    scriptEvidenceVanillaBothModified: "Both core mods altered the same vanilla method",
    scriptEvidenceVanillaRemovedModified: "One core mod removes a vanilla method the other altered",
    scriptEvidenceVanillaBothRemoved: "Both core mods remove the same vanilla method",
    scriptEvidenceVanillaBothAdded: "Both core mods add the same method to a vanilla class",
    scriptEvidenceVanillaModifiedOverridden: "Core mod altered a vanilla method the other overrides",
    scriptEvidenceVanillaRemovedOverridden: "Core mod removes a vanilla method the other overrides",
    scriptEvidenceVanillaModifiedInteraction: "Core mod altered an interaction method here",
    scriptEvidenceVanillaModifiedCalled: "Core mod altered a vanilla method the other calls",
    scriptEvidenceVanillaRemovedCalled: "Core mod removes a vanilla method the other calls",
    scriptEvidenceVanillaAddedCalled: "Calls a method only this core mod provides",
    scriptEvidenceSameVirtualOverride: "Both override the same vanilla method",
    scriptEvidenceVirtualOverrideCalled: "One overrides a vanilla method the other calls",
    scriptExplainDirect: "Direct overwrite at {short}: both mods replace the same game code, so only one version can win and the other is silently overridden. No setting fixes this; choose one of the two, or check whether the authors publish a combined or compatible version.",
    scriptExplainAlteredUse: "Changed ground at {short}: a core mod altered this game method and the other mod was written against the original, so behavior here can differ or break even though both load. It cannot be switched off inside the other mod; check the core mod's settings or documentation for anything about {short}, and test this area in game.",
    scriptExplainShared: "Shared point at {short}: both mods change the same game state or interaction, so one can overwrite the other's state. If either mod has a setting to turn off the feature that touches {short}, disabling it on one side usually removes this conflict. The Manager cannot see mod settings, so check both mods' options for that feature; if there is no such option, test in game.",
    scriptExplainWeak: "Weak note at {short}: this is normal coexistence for script mods (shared library, listening to the same event, or a common game call). Nothing to disable and nothing to fix.",
    conflictTextExplanation: "The same STBL TGI exists with different text payloads. This is a text/localization override.",
    conflictPotentialExplanation: "The same TGI exists with a different payload, but its resource family is not yet classified deeply enough for a stronger conclusion.",
    conflictMixedExplanation: "This package pair contains multiple classes of differing shared resources.",
    sharedCount: "Shared TGIs",
    samePayloadCount: "Identical Payloads",
    differentPayloadCount: "Different Payloads",
    resourceClass: "Resource Class",
    payloadA: "Payload A",
    payloadB: "Payload B",
    impact: "Impact",
    noConflictFindings: "No findings match the current search and filter.",
    conflictAnalysisTruncated: "Conflict pair list was limited for performance.",
    resourceCfg: "Resource.cfg",
    resourceCfgWarnings: "Resource.cfg warnings",
    loadPriority: "Load Priority",
    matchingRule: "Matching Rule",
    loadOrder: "Load Order",
    higherPriorityWins: "Higher Resource.cfg priority takes precedence for this pair.",
    samePriorityUnknown: "Both packages have the same Resource.cfg priority. The winner is not inferred.",
    partialPriorityUnknown: "Only one package matches Resource.cfg. This pair cannot cause an in-game resource conflict under these loading rules.",
    unmatchedPriorityUnknown: "Neither package matches Resource.cfg. These files may coexist in the scanned folder without being loaded by the game.",
    missingResourceCfg: "No Resource.cfg was found at the selected root or its parent.",
    advancedCfgUnknown: "This Resource.cfg uses advanced traversal or conditional directives. The Manager will not infer a winner from Priority alone.",
    likelyHigherPriority: "Higher Priority",
    conflictsNext: "Resource-level conflict analysis is implemented in read-only mode.",
  },
  pt: {
    manager: "Organizar",
    dashboard: "Limpeza",
    dashboardIntro: "O que precisa de atenção no seu Mods: duplicados, conflitos, arquivos que o jogo ignora. Siga as recomendações ou escolha você, e mande para a quarentena sem apagar nada.",
    dashboardEmpty: "Escaneie uma pasta Mods para ver todos os packages e o estado de cada um.",
    dashboardColPackage: "Pacote",
    organizeColResources: "Recursos",
    dashboardColFolder: "Pasta",
    dashboardColType: "Tipo",
    dashboardColSize: "Tamanho",
    dashboardColState: "Estado",
    dashboardQuarantine: "Mandar para a Quarentena",
    dashboardSelected: "selecionados",
    dashboardFilterProblems: "Precisam de atenção",
    dashboardFilterAll: "Todos os packages",
    dashboardStateDuplicate: "Duplicado",
    dashboardStateCollision: "Colisão de Destino",
    reviewCollisionsInCleanup: "Revisar Colisões no Cleanup",
    dashboardStateConflict: "Conflito",
    dashboardStateUnreadable: "Ilegível",
    dashboardStateStore: "Store criptografado",
    dashboardStateNotLoaded: "Não carrega (Resource.cfg)",
    dashboardStateReview: "Precisa de revisão",
    dashboardStateOk: "OK",
    dashboardSelectState: "Selecionar todos",
    recReasonSamePriority: "Mesma prioridade de {name}: não é garantido qual dos dois vence.",
    recReasonGameIgnores: "Perde para {name} nos recursos em comum; os outros recursos dele continuam carregando.",
    recReasonGameUses: "O jogo usa este nos recursos em comum (prioridade maior que {name}).",
    recReasonKeeperNewest: "Versão mais nova deste arquivo.",
    dashboardLoadingTitle: "Carregamento do jogo e Resource.cfg",
    recReasonKeeperWinner: "Vence o conflito: prioridade de carregamento maior.",
    recReasonKeeperChosen: "Escolhida por você.",
    recReasonKeeperFirst: "Primeira cópia pela pasta.",
    recReasonKeeperOrganized: "Já está na pasta organizada.",
    recReasonKeeperLoaded: "Carregada pelo jogo com prioridade {priority}.",
    recReasonConflictReview: "Mods diferentes alteram os mesmos recursos. Decida qual você quer.",
    recReasonUnreadable: "Arquivo ilegível ou danificado.",
    recReasonStore: "Package criptografado da Store. O jogo não o carrega da pasta Mods.",
    recReasonOverridden: "Totalmente coberto por {name}, que carrega com prioridade maior. O jogo nunca usa este arquivo.",
    recReasonExtraCopy: "Cópia extra. Fica a cópia em {folder}.",
    recReasonCollision: "Já existe um arquivo diferente com este nome no destino. Revise qual fica.",
    recReasonKeepOne: "Mantido para que ao menos uma cópia deste pacote fique.",
    applyRecommendations: "Aplicar Recomendações",
    recommended: "Recomendado",
    recReview: "Revisar",
    recRemove: "Sair",
    recKeep: "Fica",
    dashboardColAction: "Recomendação",
    dashboardSelectExtraCopies: "Selecionar cópias extras",
    confirmDashboardQuarantineTitle: "Mandar os packages selecionados para a Quarentena?",
    dashboardKeepOne: "A seleção inclui todas as cópias de {name}. Deixe pelo menos uma cópia.",
    dashboardPending: "Duplicados e conflitos ainda estão sendo analisados.",
    dashboardQuarantineBlocked: "Alguns packages selecionados não podem ir para a quarentena",
    duplicates: "Duplicados",
    conflicts: "Conflitos",
    catalog: "Catálogo",
    converter: "Conversor",
    converterIntro: "Converta arquivos Sims3Pack para .package ou .world com segurança, separadamente ou em conjunto.",
    restore: "Restaurar",
    language: "Idioma:",
    chooseModsFolder: "Escolher Pasta de Mods",
    noFolder: "Nenhuma pasta selecionada.",
    scanCcs: "Analisar CCs",
    clearList: "Limpar Lista",
    scanning: "Analisando packages…",
    progressStarting: "Preparando análise…",
    progressScanning: "Analisando packages…",
    progressFingerprinting: "Gerando fingerprints…",
    progressIndexing: "Indexando resources…",
    progressComparing: "Comparando candidatos…",
    progressCancelling: "Cancelando…",
    analyzeBefore: "Analise antes de organizar",
    safetyMessage: "Os packages são classificados pelos resources reais. Escanear só lê os arquivos: dá para apenas ver seu CC. Nada é movido até você revisar um plano e confirmar.",
    readOnlyStage: "Analise primeiro, visualize cada movimento e só depois organize.",
    packages: "Packages",
    classified: "Classificados",
    mixed: "Mistos",
    needsReview: "Requer Revisão",
    invalid: "Inválidos",
    unknown: "Desconhecidos",
    chooseToBegin: "Escolha uma pasta de Mods para começar.",
    search: "Buscar por nome, Instance ID ou TGI",
    filter: "Filtro",
    allStatuses: "Todos os estados",
    pendingOrganization: "A organizar",
    selectPackage: "Selecione um package para ver a classificação.",
    detectedFrom: "Detectado por",
    category: "Categoria",
    subCategory: "Subcategoria",
    gender: "Gênero",
    age: "Idade",
    species: "Espécie",
    usageCategories: "Categorias do catálogo",
    suggestedDestination: "Destino sugerido",
    resources: "Resources",
    originalPath: "Caminho atual",
    warnings: "Notas para revisão",
    noDestination: "Sem destino automático",
    outsidePackages: "Fora de Mods/Packages: este arquivo fica onde está e nunca é movido.",
    noResults: "Nenhum package corresponde aos filtros atuais.",
    scanComplete: "Análise concluída",
    scanFailed: "Falha na análise",
    previewPlan: "Visualizar Plano",
    planning: "Montando plano…",
    planFailed: "Falha no plano",
    selectAllVisible: "Selecionar Tudo",
    selectNoneVisible: "Selecionar Nenhum",
    selected: "Selecionados",
    organizationPlan: "Plano de Organização",
    simulationOnly: "Preview de segurança. Nada será movido até escolher Organizar Selecionados.",
    readyToMove: "Prontos",
    collisions: "Colisões",
    planCollisionsSkipped: "Colisões para revisar",
    organizationResult: "Resultado da Organização",
    organizedPackages: "packages organizados",
    duplicatesPending: "duplicados idênticos pendentes de revisão",
    collisionsPending: "colisões pendentes de revisão",
    reviewDuplicates: "Revisar Duplicados",
    reviewCollisions: "Revisar Colisões",
    collisionReviewTitle: "Colisões Ignoradas",
    collisionReviewIntro: "Estes packages ficaram intactos porque arquivos diferentes apontam para o mesmo destino.",
    collisionReviewSafety: "Nenhum arquivo em colisão foi movido ou sobrescrito.",
    duplicatesSkipped: "Duplicados para revisar",
    duplicateSkipped: "Duplicado idêntico · revisar",
    moveToNotCategorized: "Manter no lugar",
    duplicateToReview: "Duplicado · manter no lugar",
    collisionToReview: "Colisão · manter no lugar",
    blocked: "Bloqueados",
    foldersToCreate: "Pastas",
    manifestPreview: "Prévia do registro de restauração",
    reviewBeforeMove: "Revise todas as alterações antes de organizar.",
    planNothingReadyCollisions: "Nada aqui pode ser organizado: todos os pacotes selecionados colidem com um arquivo diferente no destino, então todos ficam onde estão.",
    planNothingReady: "Nada aqui pode ser organizado: nenhum pacote selecionado está pronto para mover.",
    close: "Fechar",
    cancel: "Cancelar",
    cancelAnalysis: "Cancelar",
    cancelling: "Cancelando…",
    cancelled: "Análise cancelada",
    technicalDetails: "Mostrar Detalhes Técnicos",
    hideTechnicalDetails: "Ocultar Detalhes Técnicos",
    previewLoading: "Carregando thumbnail…",
    previewUnavailable: "Thumbnail não disponível.",
    previewOpenLocation: "Clique na thumbnail para abrir a localização do package.",
    technicalDetailsLoading: "Lendo resources do package…",
    technicalDetailsError: "Não foi possível carregar os detalhes técnicos",
    showingResourceLimit: "Exibindo os primeiros 500 resources",
    fileSha256: "SHA-256 do arquivo",
    dbpfVersion: "Versão DBPF",
    compression: "Compressão",
    diskSize: "Tamanho no disco",
    memorySize: "Tamanho em memória",
    payloadHash: "SHA-256 do payload",
    resourceTechnicalDetails: "Detalhes dos resources",
    meshInformation: "Informações da Mesh",
    meshHighestPolycount: "Maior polycount visível",
    meshHighestVertices: "Vértices no maior polycount",
    meshLods: "Polycount por LOD",
    meshResources: "Resources de mesh",
    meshTriangles: "Triângulos",
    meshVertices: "Vértices",
    meshGroups: "Grupos",
    meshShadow: "Sombra",
    meshUnknownLod: "LOD desconhecido",
    meshNoData: "Nenhum dado de mesh GEOM/MLOD/MODL compatível encontrado.",
    meshWarnings: "Notas da análise de mesh",
    cacheReused: "Cache reutilizado",
    cacheUpdated: "Cache atualizado",
    restoreHistory: "Organizações anteriores",
    restoreHistoryHint: "Registros criados ao organizar. Escolha um para ver como desfazer aquela organização.",
    refreshHistory: "Atualizar",
    noRestoreHistory: "Nenhum registro de organização anterior foi encontrado para esta pasta de Mods.",
    invalidManifest: "Registro inválido",
    manifestFiles: "arquivos",
    differentRoot: "Outra pasta de Mods",
    cacheTitle: "Cache de Análise",
    cacheHint: "O cache de análise deixa as próximas análises mais rápidas. Limpe se os resultados parecerem desatualizados; ele é refeito na próxima análise.",
    cacheNoData: "Sem informações de cache.",
    openCacheFolder: "Abrir Cache",
    clearCache: "Limpar Cache",
    confirmClearCacheTitle: "Limpar o cache de análise?",
    confirmClearCacheMessage: "Somente os fingerprints em cache serão apagados. Seus pacotes e registros de restauração não serão alterados.",
    performanceDiagnostics: "Desempenho",
    scanTime: "Análise",
    totalTime: "Total",
    hashingTime: "Hashing",
    dbpfReadTime: "Leitura DBPF",
    resourceDecodeTime: "Descompressão/resources",
    comparisonTime: "Comparação",
    cacheEntries: "Itens no cache",
    cacheSize: "Tamanho do cache",
    openPackageLocation: "Abrir Localização do Package",
    classificationReason: "Evidência da classificação",
    classificationConfidence: "Confiança da classificação",
    whyCategory: "Por que esta categoria?",
    whyTechnicalEvidence: "Evidência técnica",
    whyConfidence: "Confiança {confidence}",
    whySummaryClassified: "{source} identifica este pacote como {category}. A confiança é {confidence} com base nessa evidência.",
    whySummaryClassifiedNoSource: "A análise classificou este pacote como {category}. A confiança é {confidence} com base nas evidências abaixo.",
    whySummaryManual: "Este destino vem da sua revisão manual salva, não da classificação automática.",
    whySummaryMixed: "As evidências apontam para mais de uma categoria possível, então o Manager não vai escolher automaticamente.",
    whySummaryReview: "As evidências disponíveis não são fortes ou específicas o bastante para organização automática.",
    whySummaryUnknown: "A análise verificou {checked}, mas não encontrou evidência confiável de categoria.",
    whySummaryInvalid: "Não foi possível ler este pacote com confiabilidade suficiente para classificá-lo. A análise verificou {checked}.",
    whyCandidates: "Destinos possíveis: {destinations}",
    whyNextReview: "Categorize manualmente no Organizer ou crie uma regra se esse padrão se repetir.",
    whyNextInvalid: "Verifique o arquivo fora do Manager ou deixe-o fora da organização automática.",
    whyCheckedResources: "{count} resources",
    whyCheckedNothing: "o conteúdo do pacote",
    whySourceManualReview: "Revisão manual",
    whySourceInternalCreator: "Metadados internos do criador",
    whySourceInternalScriptIdentity: "Identidade interna do script",
    whySourceModName: "Nome interno do mod",
    whySourceModFolderCompanion: "Pacote companheiro na mesma pasta",
    whySourceNRaasInternal: "Identidade interna NRaas",
    whySourceStblSlider: "Evidência de slider no STBL",
    creator: "Criador",
    modName: "Nome do mod",
    gameplayCategory: "Categoria de jogabilidade",
    confidenceHigh: "Alta",
    confidenceMedium: "Média",
    confidenceLow: "Baixa",
    confidenceManual: "Manual",
    keptUncategorized: "Mantidos no lugar",
    manifestRoot: "Raiz do registro",
    selectedRoot: "Raiz de Mods selecionada",
    rootMatch: "Raízes correspondem",
    rootMismatch: "Outra pasta de Mods — restauração bloqueada",
    intentionalOverride: "Override Intencional",
    markIntentional: "Marcar como Intencional",
    ignoreSession: "Ignorar Nesta Sessão",
    markIntentionalHelp: "Salvo para este par exato de packages (por SHA): o override é tratado como intencional e sai das contagens de conflitos acionáveis.",
    ignoreSessionHelp: "Oculta este conflito só até fechar o app; ele volta a aparecer na próxima sessão.",
    conflictMarkNoFileChange: "Nenhuma opção move ou exclui arquivos nem muda a ordem de carregamento.",
    conflictCorrectionTitle: "Corrigir este conflito",
    conflictCorrectionHelp: "Escolha o package que vai continuar usando. Ele fica em Mods e na ordem de carregamento; o outro é movido para fora do caminho. Nada é excluído.",
    keepThisOne: "Usar este",
    keptThisOne: "Mantido",
    conflictCorrectionDestination: "Para onde vai o outro package",
    conflictCorrectionQuarantine: "Quarentena (recomendado, reversível)",
    conflictCorrectionQuarantineHelp: "Movido para fora de Packages com manifesto. Restaure quando quiser na aba Restaurar.",
    conflictCorrectionFolder: "Outra pasta",
    conflictCorrectionFolderHelp: "Escolha uma pasta fora de Packages (ou fora de Mods) para ele parar de carregar. A movimentação é registrada e pode ser desfeita em Estrutura.",
    conflictCorrectionChooseFolder: "Escolher pasta…",
    conflictCorrectionNoFolder: "Nenhuma pasta escolhida ainda.",
    conflictCorrectionInsidePackages: "Essa pasta fica dentro de Packages, então o package ainda poderia carregar e conflitar. Escolha Quarentena ou uma pasta fora de Packages.",
    conflictCorrectionReview: "Revisar correção",
    conflictCorrectionChooseKeep: "Escolha primeiro qual package fica.",
    conflictCorrectionInactive: "Correção indisponível: pelo menos um lado não carrega com o Resource.cfg atual, então não há conflito ativo para corrigir.",
    conflictCorrectionIdentical: "Correção indisponível: os recursos compartilhados são idênticos, então nenhum lado sobrescreve o outro.",
    conflictCorrectionProtected: "O package a mover está numa pasta protegida ({folder}). Desproteja primeiro.",
    conflictCorrectionReadOnly: "Modo somente leitura: a correção de conflito não pode mover arquivos.",
    conflictCorrectionMultiple: "O package a mover também aparece em {count} outro(s) conflito(s); movê-lo afeta esses também.",
    confirmConflictCorrectionTitle: "Corrigir este conflito?",
    confirmConflictCorrectionMessage: "Manter: {keep}\nMover: {move}\nDestino: {destination}\nNada é excluído. {reversible}",
    conflictCorrectionReversibleQuarantine: "Reversível na aba Restaurar (histórico de quarentena).",
    conflictCorrectionReversibleFolder: "Registrado no log de operações manuais; desfaça em Estrutura.",
    conflictCorrectionConfirmAction: "Mover o outro package",
    conflictCorrectionDone: "Conflito corrigido: mantido {keep}, movido {move}.",
    conflictCorrectionFailed: "A correção do conflito falhou",
    applyRecommendationsHelp: "Aplicar Recomendações: seleciona as remoções recomendadas para você — cópias duplicadas extras, perdedores de conflito totalmente sobrescritos pelo vencedor e packages inválidos/ilegíveis — e move para a Quarentena após confirmação.",
    dashboardQuarantineHelp: "Mandar para a Quarentena: move só os packages que você mesmo selecionou, após confirmação. Nada é excluído.",
    clearMark: "Limpar Marcação",
    ignoredSession: "Ignorado Nesta Sessão",
    selectForQuarantine: "Selecionar para preview de quarentena",
    previewQuarantine: "Visualizar Quarentena",
    keepThisCopy: "Manter esta cópia",
    keptCopy: "Mantida",
    quarantineHint: "Escolha a cópia que fica. As outras vão para a quarentena, nunca são apagadas, e podem ser restauradas na aba Restaurar.",
    quarantinePreviewOnly: "Preflight da quarentena — revise os arquivos e o destino antes de mover.",
    quarantineRoot: "Destino da quarentena",
    quarantineReady: "Prontos para quarentena",
    executeQuarantine: "Mover para Quarentena",
    confirmQuarantineTitle: "Mover os duplicados selecionados para a Quarentena?",
    confirmQuarantineMessage: "Os arquivos selecionados serão movidos para fora de Packages após um novo preflight de SHA-256. Nada será apagado ou sobrescrito e falhas serão revertidas.",
    quarantineComplete: "Quarentena concluída",
    restoreQuarantine: "Restaurar Quarentena",
    confirmRestoreQuarantineTitle: "Restaurar packages em quarentena?",
    confirmRestoreQuarantineMessage: "Os packages em quarentena voltarão aos caminhos originais. Nada será sobrescrito.",
    confirmRecoverQuarantineTitle: "Recuperar quarentena interrompida?",
    confirmRecoverQuarantineMessage: "A quarentena interrompida será desfeita para os caminhos originais. Nada será sobrescrito.",
    quarantineRestored: "Quarentena restaurada",
    recoverQuarantine: "Recuperar Quarentena interrompida",
    quarantineRecovered: "Recuperação da Quarentena concluída",
    dependencySkippedLarge: "Recursos muito grandes ignorados por segurança",
    dependencyTruncated: "Limite de resultados atingido; análise incompleta",
    manualReview: "Revisão Manual",
    manualDestination: "Destino aprovado",
    saveManualReview: "Salvar Revisão",
    clearManualReview: "Limpar Revisão",
    manualReviewHint: "Use uma pasta como Sliders\\Rosto ou Jogabilidade\\Outros. A decisão é salva pelo SHA-256 e nunca altera o package.",
    manualReviewSaved: "Revisão manual salva",
    needsCategorization: "Precisa de categorização",
    needsCategorizationSummary: "{count} package(s) podem ser categorizados manualmente aqui.",
    categorizationBlockedSummary: "{count} fora desta fila (já organizados, inválidos, fora de Packages, protegidos ou cobertos por regra).",
    categorizeSelected: "Organizar selecionados manualmente ({count})",
    categorizePackage: "Organizar manualmente",
    selectForCategorization: "Selecionar para categorização manual",
    manualCategorization: "Organização manual",
    manualCategorizationHint: "Escolha Pasta existente ou Criar nova pasta. As sugestões são atalhos opcionais. Os packages selecionados serão movidos após a confirmação.",
    destinationSearch: "Busque destinos existentes, ex.: Cabelos\\Feminino",
    destinationSuggestions: "Sugestões deste package",
    destinationChoices: "Destinos existentes",
    finalDestination: "Destino final: {destination}",
    finalDestinationHint: "O plano de organização pode compactar a profundidade se o Resource.cfg exigir.",
    applyCategorization: "Revisar movimentação manual",
    clearManualCategorization: "Limpar categorização manual",
    categorizationReadOnly: "Modo somente leitura: a categorização manual não pode ser salva.",
    categorizationRulePrecedence: "Uma regra personalizada cobre pelo menos um package selecionado e tem precedência sobre a categorização manual.",
    categorizationInvalidDestination: "Use uma pasta relativa dentro de Packages, sem unidade, barra inicial, .. ou caracteres inválidos do Windows.",
    categorizationSaved: "{count} package(s) movidos manualmente.",
    categorizationCleared: "Categorização manual limpa de {count} package(s).",
    categorizationFailures: "{count} package(s) não puderam ser atualizados: {details}",
    manualBadge: "Manual",
    createNewFolderHint: "Digite um caminho relativo, ex.: Objetos\\Veículos\\Bicicletas. A pasta será criada dentro de Packages ao mover os packages selecionados e depois protegida automaticamente.",
    newFolderWillBeCreated: "Nova pasta será criada: {destination}",
    manualMoveConfirmSummary: "{ready} prontos para mover · {already} já estão lá · {collisions} colisão(ões) · {blocked} bloqueados. Destino: {destination}.",
    manualMoveProtected: "Após mover com sucesso, a pasta exata de destino será adicionada às pastas protegidas.",
    manualMoveProtectedDone: "Pasta de destino protegida: {folders}.",
    confirmManualMove: "Mover packages selecionados",
    manualMoveNoReady: "Nenhum package selecionado pode ser movido para este destino.",
    clearSelection: "Limpar Seleção",
    navigationFailed: "Não foi possível abrir a localização",
    savedIntentionalOverride: "Override Intencional Salvo",
    auditReport: "Relatório de Auditoria",
    auditReportHint: "Exporte classificações, duplicados, conflitos e decisões de revisão.",
    exportAuditReport: "Exportar Relatório",
    exportingAuditReport: "Exportando relatório…",
    auditReportSaved: "Relatório de auditoria salvo",
    auditReportFailed: "Falha ao exportar auditoria",
    openReportFolder: "Abrir Relatórios",
    reportNotAnalyzed: "Não analisado",
    analysisQueued: "Aguardando a análise anterior…",
    analysisStatusLabel: "Estado da análise",
    analysisStatus_not_run: "Não executada",
    analysisStatus_running: "Em andamento",
    analysisStatus_queued: "Na fila",
    analysisStatus_completed: "Concluída",
    analysisStatus_cancelled: "Cancelada",
    analysisStatus_failed: "Falhou",
    analysisStatus_cleared: "Removida da lista",
    analysisErrorLabel: "Erro da análise",
    reportGeneratedAt: "Gerado em",
    reportDecision: "Decisão de revisão",
    confirmRemoveEmptyTitle: "Remover pasta vazia?",
    confirmRemoveEmptyMessage: "Somente esta árvore de pastas vazias será removida. Nenhum arquivo package será apagado. Arquivos lixo do sistema (desktop.ini, Thumbs.db, .DS_Store) dentro dela também podem ser removidos.",
    removeEmptyFolderAction: "Remover Pasta Vazia",
    structure: "Estrutura",
    structureIntro: "Crie pastas, mova arquivos ou pastas e renomeie pastas dentro da raiz de Mods selecionada.",
    structureUp: "Subir",
    createFolder: "Criar Pasta",
    moveSelected: "Mover Selecionado",
    renameFolder: "Renomear Pasta",
    currentFolder: "Pasta atual",
    structureChooseRoot: "Escolha uma pasta de Mods para gerenciar sua estrutura.",
    selectStructureItem: "Selecione um arquivo ou uma pasta.",
    targetFolder: "Pasta de destino",
    newFolderPath: "Caminho da nova pasta",
    newFolderPathHint: "Você pode criar pastas aninhadas, por exemplo: Criador\\Cabelos\\Feminino.",
    newFolderName: "Novo nome da pasta",
    createFolderTitle: "Criar pasta",
    renameFolderTitle: "Renomear pasta",
    moveTitle: "Mover item",
    createFolderMessage: "A pasta será criada dentro da pasta atual. Caminhos aninhados são permitidos.",
    renameFolderMessage: "Renomeie a pasta selecionada. Destinos existentes nunca são sobrescritos.",
    moveMessage: "Escolha outra pasta dentro da raiz de Mods selecionada. Destinos existentes nunca são sobrescritos.",
    fileType: "Arquivo",
    folderType: "Pasta",
    itemType: "Tipo",
    structureSize: "Tamanho",
    structurePath: "Caminho",
    structureComplete: "Estrutura atualizada",
    structureFailed: "Falha na operação de estrutura",
    structureNoItems: "Esta pasta está vazia.",
    openStructureLocation: "Abrir Localização",
    manualOperations: "Operações manuais de estrutura",
    tools: "Ferramentas",
    toolsIntro: "Regras de organização, conversão de Sims3Pack e o cache de análise.",
    profilesRules: "Perfis",
    healthResourceCfg: "Saúde",
    snapshotsCompare: "Snapshots e Comparação",
    inboxNewCc: "Inbox",
    technicalLab: "Técnico",
    operationHistory: "Histórico",
    createRule: "Criar Regra",
    createRuleFromPackage: "Criar uma regra a partir deste pacote",
    ruleFromPackageTitle: "Criar uma regra a partir deste pacote",
    ruleSendMatchingTo: "Enviar pacotes como este para",
    ruleWhenMatches: "Aplicar a pacotes que tenham:",
    protectedChecklistEmpty: "Analise sua pasta Mods para ver as pastas que você pode proteger.",
    recommended: "recomendado",
    reviewDetailsTitle: "Precisa de revisão",
    reviewDetailsIntro: "O Manager não conseguiu decidir uma categoria para este pacote. Mande para a Manager Review e decida lá, ou classifique você mesmo na aba Organizar.",
    reviewReasonGeneric: "O pacote não corresponde a uma única categoria clara.",
    reviewDetailsOutside: "Este pacote está em Overrides (fora de Packages) e provavelmente está certo onde está. Reveja você mesmo se tiver dúvida; o Manager não vai movê-lo.",
    sendToReview: "Enviar para Manager Review",
    reviewSentNotice: "Enviado para Manager Review: {name}",
    reviewNotMovedNotice: "{name} fica onde está; está fora das pastas que o Manager organiza.",
    reorganizeTitle: "Organizar de novo?",
    reorganizeMessage: "A quarentena liberou {packages} pacote(s) na Manager Review e esvaziou {folders} pasta(s). Analisar de novo e organizar o que agora pode ser colocado no lugar? Você vai ver o plano antes de qualquer mudança.",
    reorganizeAction: "Organizar de Novo",
    planToReview: "Para Manager Review",
    goesToReview: "Vai para Manager Review",
    busyPlanTitle: "Preparando o plano…",
    busyPlanMessage: "Verificando para onde vai cada pacote selecionado.",
    busyOrganizingTitle: "Organizando pacotes…",
    busyOrganizingMessage: "Movendo os arquivos e salvando o manifesto de restauração. Não feche o Manager.",
    busyQuarantineTitle: "Processando a quarentena…",
    busyQuarantineMessage: "Verificando e movendo os pacotes selecionados.",
    busyRestoreTitle: "Restaurando…",
    busyRestoreMessage: "Colocando os arquivos de volta onde estavam.",
    busyHealthTitle: "Verificando o Resource.cfg…",
    busyHealthMessage: "Lendo quais pacotes o jogo vai carregar.",
    healthIntro: "Mostra como o jogo vai carregar sua pasta Mods de acordo com o Resource.cfg. Problemas encontrados lista só problemas de carregamento/leitura; pastas vazias ficam separadas abaixo, como limpeza.",
    healthNoFindings: "Nenhum problema encontrado. O jogo carrega todos os pacotes.",
    showFullLoadOrder: "Ver todos os pacotes na ordem de carregamento ({count})",
    loadOrderTitle: "Ordem de carregamento",
    loadOrderSummary: "Todos os pacotes da raiz selecionada, maior prioridade do Resource.cfg primeiro.",
    loadOrderSearch: "Buscar pelo caminho",
    loadOrderAll: "Todos os pacotes",
    loadOrderCovered: "Carregados pelo jogo",
    loadOrderNotCovered: "Não cobertos",
    loadOrderAllPriorities: "Todas as prioridades",
    loadOrderCount: "{count} de {total} pacotes",
    healthOutsideGroup: "{count} package(s) fora da raiz selecionada em {folder}. O Manager não vai movê-los.",
    healthUnreadableGroup: "{count} package(s) ilegível(is) em {folder}.",
    healthLoading: "Verificando…",
    healthGameLoads: "Carregados pelo jogo",
    healthPriority: "Prioridade",
    healthRulePackages: "{count} pacotes · linha {line}",
    healthAdvancedCfg: "O Resource.cfg usa diretivas avançadas; a ordem mostrada pode não ser exata.",
    healthNotLoadedDetail: "O jogo não vai carregar este pacote: nenhuma linha do Resource.cfg cobre a pasta dele.",
    healthUncoveredGroup: "{count} package(s) em {folder} não são carregados: nenhuma linha do Resource.cfg cobre esta pasta/profundidade.",
    healthUncoveredRoot: "raiz da pasta Mods",
    healthUncoveredExamples: "Caminhos de exemplo",
    healthAddToResourceCfg: "Adicionar ao Resource.cfg",
    healthMoveToPackages: "Mover para Packages",
    healthContentPatchDetail: "Patch de conteúdo da Store da EA no lugar errado. Ele pertence a Documentos\\Electronic Arts\\The Sims 3\\ContentPatch\\, não à pasta Mods, então não é contado como conflito.",
    healthMoveToContentPatch: "Mover para a pasta ContentPatch",
    healthContentPatchStat: "ContentPatch em Mods",
    confirmContentPatchTitle: "Mover ContentPatch.package?",
    confirmContentPatchMessage: "{source} será movido para {destination}. A pasta ContentPatch será criada se não existir. Nada será sobrescrito.",
    confirmContentPatchIdenticalMessage: "Um ContentPatch.package idêntico ({size}) já está em {destination}. Só a cópia em Mods ({source}) será removida; o arquivo de destino permanece.",
    confirmContentPatchReplaceMessage: "Já existe um ContentPatch.package diferente em {destination} ({destinationSize}, {destinationDate}). Ele receberá um backup ao lado antes de ser substituído por {source} ({sourceSize}, {sourceDate}).",
    contentPatchMovedNotice: "ContentPatch.package movido para a pasta ContentPatch.",
    notEligibleContentPatch: "Patch de conteúdo da Store da EA: use Limpeza > Problemas Encontrados para movê-lo para a pasta ContentPatch.",
    healthCfgFixUnavailable: "Edição do Resource.cfg indisponível: {reason}",
    healthMoveUnavailable: "Movimento indisponível: {reason}",
    healthFixReason_missing_cfg: "nenhum Resource.cfg foi encontrado.",
    healthFixReason_advanced_cfg: "o Resource.cfg usa diretivas avançadas Scan/Select/End/StopScan.",
    healthFixReason_too_deep: "os packages estão aninhados além de 12 níveis de pasta.",
    healthFixReason_no_new_patterns: "os padrões necessários já existem.",
    healthFixReason_root_files: "os packages estão diretamente na raiz.",
    healthFixReason_standard_folder: "Packages/Overrides ficam onde estão; adicione linhas mais profundas ao Resource.cfg.",
    healthFixReason_outside_root: "a pasta está fora da raiz selecionada.",
    healthFixReason_protected: "a pasta é protegida.",
    healthFixReason_collisions: "{count} colisão(ões) no destino, por exemplo {example}.",
    healthFixReason_read_only: "o Manager está em modo somente leitura.",
    confirmAddResourceCfgTitle: "Adicionar pasta ao Resource.cfg?",
    confirmAddResourceCfgMessage: "Estas linhas exatas serão acrescentadas ao Resource.cfg. Antes, será criado um backup com data/hora ao lado dele:\n\n{lines}",
    confirmMoveUncoveredTitle: "Mover pasta para Packages?",
    confirmMoveUncoveredMessage: "{count} package(s) em {folder} serão movidos para {destination}. Nada será sobrescrito; colisões bloqueiam o movimento.",
    healthUnreadableDetail: "Não pôde ser lido (arquivo danificado ou criptografado da EA Store).",
    healthOutsideDetail: "Fora de Mods\\Packages: o Manager não vai movê-lo.",
    healthEmptyFolderDetail: "Árvore de pastas vazias",
    healthEmptyFolderProtected: "Pasta protegida — mantida",
    healthEmptyFoldersHint: "Só limpeza: estas pastas não afetam o carregamento do jogo. Pastas vazias aninhadas são agrupadas na pasta principal.",
    healthEmptyFoldersNone: "Nenhuma pasta vazia.",
    healthEmptyFoldersProtectedCount: "{count} pasta(s) vazia(s) protegida(s) será(ão) mantida(s).",
    removeAllEmptyFolders: "Remover todas as pastas vazias",
    healthEmptyRemoved: "{count} pasta(s) vazia(s) removida(s).",
    healthEmptyNoneRemoved: "Nenhuma pasta vazia foi removida. Pastas protegidas ou que não estão mais vazias foram mantidas.",
    confirmRemoveEmptyFoldersTitle: "Remover todas as pastas vazias?",
    confirmRemoveEmptyFoldersMessage: "{count} árvore(s) de pastas vazias será(ão) removida(s). Nenhum arquivo package será apagado. Arquivos lixo do sistema (desktop.ini, Thumbs.db, .DS_Store) dentro delas também podem ser removidos. Pastas protegidas são mantidas.",
    protectedPackage: "Fica onde está: dentro da pasta protegida {folder}.",
    ruleSendsTo: "A regra personalizada {rule} manda para {destination}.",
    protectedStatus: "Protegido",
    storeOutsidePackages: "Lote/mundo da Store, fora de Packages",
    protectedCount: "Protege {count} pacotes da última análise",
    ruleMatchCount: "combina com {count} pacotes",
    protectedOutsideRoot: "Escolha uma pasta dentro da pasta Mods selecionada.",
    chooseEllipsis: "Escolher…",
    organizationTools: "Organização",
    protectedFoldersHint: "Pacotes dentro destas pastas ficam onde estão ao organizar. Um nome como NRaas protege essa pasta em qualquer lugar dentro de Mods.",
    advancedOptions: "Opções avançadas",
    saveSettings: "Salvar",
    quarantineHistory: "Pacotes em quarentena",
    quarantineHistoryHint: "Pacotes removidos pela Limpeza. Traga-os de volta ao lugar original ou conclua uma movimentação interrompida.",
    noQuarantineHistory: "Nada foi mandado para a quarentena ainda.",
    quarantineStatusComplete: "Na quarentena",
    quarantineStatusRestored: "Restaurado",
    quarantineStatusInterrupted: "Interrompido",
    quarantineStatusRolledBack: "Cancelado, nada foi movido",
    restoreRecordAction: "Restaurar",
    deleteHistoryRecord: "Excluir registro",
    confirmDeleteRestoreRecordTitle: "Excluir este registro de organização?",
    confirmDeleteRestoreRecordMessage: "Só este registro do histórico será excluído. Seus pacotes e arquivos ficam onde estão, mas esta organização não poderá mais ser desfeita pelo Manager.",
    confirmDeleteQuarantineRecordTitle: "Excluir este registro de quarentena?",
    confirmDeleteQuarantineRecordMessage: "Só este registro do histórico será excluído. Os pacotes continuarão na pasta de quarentena, mas o Manager não os listará nem restaurará a partir desta tela.",
    deleteRecordUnavailableInterrupted: "Este registro é necessário para recuperar uma operação interrompida.",
    deletingHistoryRecord: "Excluindo registro do histórico…",
    historyRecordDeleted: "Registro do histórico excluído",
    restoreStatusComplete: "Concluída",
    restoreStatusRestored: "Restaurada",
    restoreStatusRolledBack: "Revertida",
    restoreStatusPending: "Pendente",
    restoreStatusInterrupted: "Interrompida",
    toolsHelp_profiles: "Escolha para onde certos pacotes devem ir. As regras vêm antes das categorias automáticas.",
    toolsHelp_technical: "Transforma arquivos .Sims3Pack em arquivos .package ou .world com nomes legíveis.",
    compressTools: "Comprimir",
    toolsHelp_compress: "Comprima resources armazenados com RefPack, como o s3pe e o Splitter.",
    technicalTools: "Técnico",
    toolsHelp_snapshots: "Capture o estado da pasta Mods e compare depois o que mudou.",
    toolsHelp_inbox: "Analise CC novo antes de entrar nos Mods e importe com segurança.",
    toolsHelp_techsearch: "Busque por type, group, instance ou SHA, compare packages e inspecione dependências.",
    toolsHelp_mesh: "Inspecione o polycount das meshes por LOD e ache meshes pesadas sem LOD leve, somente leitura.",
    meshAnalyzer: "Mesh Analyzer",
    meshAnalyzerHint: "Análise somente leitura do polycount de todo package com meshes GEOM/MLOD/MODL, do mais pesado para o mais leve. Nada é modificado.",
    meshAnalyze: "Analisar Meshes",
    meshSortWeight: "Ordenar por peso",
    meshSortName: "Ordenar por nome",
    meshHeavyNoLowLod: "Pesada, sem LOD baixo",
    meshMorphs: "Morphs",
    meshBones: "Bones",
    meshUvChannels: "Canais UV",
    meshNoResults: "Nenhuma análise de mesh ainda. Escolha Analisar Meshes.",
    meshSummary: "{withMeshes} de {scanned} packages têm meshes · {heavy} pesadas sem LOD baixo",
    snapshotHint: "Capture o estado da pasta Mods e compare depois o que foi adicionado, removido, modificado ou movido.",
    inboxHint: "Analise CC recém-baixado antes de entrar nos Mods. A importação copia para Packages/New CC, nunca sobrescreve e grava um manifesto.",
    noSnapshots: "Nenhum snapshot ainda para esta pasta Mods.",
    packagesWord: "packages",
    duplicateInMods: "Já está nos Mods (arquivo idêntico)",
    conflictInMods: "Compartilha resources alterados com os Mods (possível conflito)",
    importDone: "{count} package(s) importado(s) para Packages/New CC.",
    addTag: "Adicionar",
    tagPlaceholder: "Nova tag",
    removeTag: "Remover tag",
    destinationPrefixExample: "ex.: CC\\2026",
    customRulesHint: "Opcional. Use uma regra só quando quiser que certos pacotes vão para um destino diferente do automático \u2014 por exemplo, cabelos cujo nome contém o nome de um criador, enviados para Cabelos\\Favoritos. O pacote precisa combinar com todos os campos preenchidos; campos vazios são ignorados. As regras também valem para pacotes que a análise não conseguiu classificar. O nome da regra é só um rótulo opcional para identificar a regra.",
    ruleDetected: "Recurso detectado",
    ruleDestinationExample: "ex.: Cabelos\\Favoritos",
    existingFolder: "Pasta existente",
    createNewFolder: "Criar nova pasta",
    ruleDestinationNewExample: "ex.: Criadora\\Cabelos\\Favoritos",
    ruleDestinationNewHint: "A pasta será criada dentro de Packages quando esta regra mover pacotes; salvar a regra ainda não a cria.",
    ruleDestinationChooseExisting: "Escolha um destino existente ou mude para Criar nova pasta.",
    ruleDestinationRequired: "Escolha ou digite uma pasta de destino.",
    ruleCategoryExample: "ex.: Cabelos",
    ruleSubcategoryExample: "ex.: Pelos Faciais",
    protectedFoldersTitle: "Não mexer nestas pastas",
    protectedFoldersManage: "Gerenciar",
    protectedFoldersButton: "Gerenciar Pastas Protegidas",
    protectedFoldersNone: "Nenhuma pasta protegida ainda",
    protectedFoldersMore: "+{count} outras",
    expandAll: "Expandir tudo",
    collapseAll: "Recolher tudo",
    expandFolder: "Expandir {folder}",
    collapseFolder: "Recolher {folder}",
    protectedTreeCount: "{count} pacotes",
    protectedTreeCountOne: "1 pacote",
    protectedTreeDirectCount: "{count} aqui",
    protectedTreeInherited: "herdado",
    protectedTreeByName: "por nome",
    protectedTreeNotInScan: "fora da análise",
    protectedTreeNoMatches: "Nenhuma pasta combina com a busca.",
    protectFolder: "Proteger {folder} e tudo dentro dela",
    unprotectFolder: "Parar de proteger {folder}",
    protectedByAncestor: "Protegido por {folder}. Desmarque essa pasta para remover esta proteção.",
    protectedByName: "Protegido pelo nome {name}, onde quer que apareça dentro de Mods.",
    partiallyProtectedFolder: "Algumas pastas internas estão protegidas. Marque para proteger {folder} inteira.",
    protectedPackagesCount: "{count} pacotes protegidos",
    protectedPackagesCountOne: "1 pacote protegido",
    emptyRules: "Nenhuma regra personalizada ainda.",
    cacheSummary: "{count} pacotes no cache · {size}",
    workspaceSettings: "Configurações do Workspace",
    readOnlyMode: "Modo somente leitura",
    activeProfile: "Perfil ativo",
    profileName: "Nome do perfil",
    addProfile: "Adicionar Perfil",
    destinationPrefix: "Prefixo de destino",
    saveProfile: "Salvar Perfil",
    deleteProfile: "Excluir Perfil",
    confirmDeleteProfileTitle: "Excluir este perfil?",
    confirmDeleteProfileMessage: "As regras personalizadas e pastas protegidas dele serão excluídas junto. Os packages não são alterados.",
    confirmDeleteRuleTitle: "Remover esta regra?",
    confirmDeleteRuleMessage: "A regra personalizada será removida. Os packages não são alterados.",
    deleteRule: "Remover Regra",
    confirmImportTitle: "Importar packages selecionados?",
    confirmImportMessage: "Os packages selecionados serão importados conforme o preview. Nada será sobrescrito.",
    protectedFolders: "Pastas Protegidas",
    chooseProtectedFolder: "Escolha uma pasta para proteger",
    customRules: "Regras Personalizadas",
    add: "Adicionar",
    ruleName: "Nome da regra",
    ruleNameExample: "ex.: Cabelos da criadora",
    nameContains: "Nome contém",
    pathContains: "Caminho contém",
    destination: "Destino",
    addRule: "Adicionar Regra",
    anyCategory: "Qualquer categoria",
    anySubCategory: "Qualquer subcategoria",
    anyDetected: "Qualquer recurso detectado",
    ruleMatches: "packages correspondem",
    ruleShadowed: "já capturados por uma regra anterior",
    ruleCatchAll: "Sem critérios: esta regra atinge todos os packages classificados.",
    ruleCatchAllConfirm: "Esta regra não tem critérios e vai atingir todos os packages classificados. Salvar mesmo assim?",
    editRule: "Editar",
    saveRule: "Salvar Regra",
    cancelEdit: "Cancelar",
    moveRuleUp: "Subir (maior prioridade)",
    moveRuleDown: "Descer (menor prioridade)",
    analyzeHealth: "Analisar de Novo",
    resourceCfgViewer: "Resource.cfg e ordem de carregamento",
    healthFindings: "Problemas encontrados",
    createSnapshot: "Criar Snapshot",
    snapshots: "Snapshots",
    compareFolders: "Comparar Duas Pastas de Mods",
    chooseFolder: "Escolher Pasta",
    compare: "Comparar",
    chooseInbox: "Escolher Pasta Inbox",
    analyzeInbox: "Analisar Inbox",
    previewImport: "Visualizar Importação",
    importNewCc: "Importar para New CC",
    packageMetadata: "Metadados do pacote",
    tags: "Tags",
    saveMetadata: "Salvar Metadados",
    advancedSearch: "Busca Técnica Avançada",
    searchAction: "Pesquisar",
    sideBySideCompare: "Comparar Packages Lado a Lado",
    analyzeDependencies: "Analisar Dependências",
    beforeAfterTree: "Antes → Depois",
    undoLast: "Desfazer Última",
    emptyFolders: "Pastas vazias",
    uncoveredPackages: "Não cobertos pelo Resource.cfg",
    outsidePackages: "Packages fora da raiz selecionada",
    readablePackages: "Packages legíveis",
    loadOrderViewer: "Ordem de carregamento",
    snapshotCreated: "Snapshot criado",
    snapshotCompare: "Comparar com atual",
    addedFiles: "Adicionados",
    removedFiles: "Removidos",
    modifiedFiles: "Modificados",
    movedFiles: "Movidos",
    inboxSource: "Origem da Inbox",
    noInbox: "Nenhuma pasta Inbox selecionada.",
    importReady: "Preview da importação pronto",
    technicalSearchHelp: "Use type:, group:, instance:, sha: ou texto livre.",
    dependenciesConservative: "Somente referências TGI exatas embutidas em resources conhecidos como portadores de referências são mostradas.",
    readOnlyEnabled: "Modo somente leitura ativado",
    readOnlyDisabled: "Modo somente leitura desativado",
    profileSaved: "Perfil salvo",
    metadataSaved: "Metadados salvos",
    exportSaved: "Exportação salva",
    noData: "Sem dados.",
    removeEmptyFolder: "Remover Pasta Vazia",

    organizeSelected: "Organizar Selecionados",
    alreadyOrganized: "Já organizado",
    collisionSame: "Arquivo idêntico já existe",
    collisionDifferent: "Arquivo diferente já existe",
    current: "Atual",
    proposed: "Proposto",
    noFoldersNeeded: "Nenhuma nova pasta precisa ser criada.",
    selectedEligible: "aptos selecionados",
    selectedManual: "manuais selecionados",
    notEligible: "Não elegível para organização automática",
    notEligibleInvalid: "Não elegível: pacote inválido ou ilegível.",
    notEligibleOutside: "Não elegível: fora de Mods\\Packages.",
    notEligibleMixed: "Não elegível: conteúdo misto precisa de revisão manual.",
    notEligibleNeedsReview: "Não elegível: precisa de revisão antes da organização automática.",
    notEligibleUnknown: "Não elegível: não foi possível classificar.",
    notEligibleConfidence: "Não elegível: a confiança da classificação não é alta.",
    notEligibleNoDestination: "Não elegível: nenhum destino foi determinado.",
    executing: "Organizando packages selecionados…",
    executionComplete: "Organização concluída",
    executionNoChanges: "Nenhum arquivo precisava ser movido",
    executionRolledBack: "A organização falhou e foi revertida",
    confirmOrganizeTitle: "Organizar os packages selecionados?",
    confirmOrganizeMessage: "Um registro de restauração será salvo antes de qualquer movimento. Nenhum arquivo sobrescreverá um destino existente.",
    restoreIntro: "Escolha um registro de organização anterior para ver exatamente o que será desfeito antes de alterar os arquivos.",
    chooseManifest: "Escolher registro de restauração",
    noManifest: "Nenhum registro de restauração selecionado.",
    previewRestore: "Visualizar Restauração",
    restorePreviewSummary: "Pré-visualização da restauração",
    restorePreviewSafety: "Revise todas as alterações antes de restaurar. Nada será sobrescrito.",
    executeRestore: "Restaurar Estrutura",
    tracked: "Rastreados",
    readyToRestore: "Prontos",
    newFiles: "Arquivos Novos",
    restorePreviewing: "Analisando registro de restauração…",
    restoreReady: "Preview da restauração pronto",
    restoreFailed: "Falha na restauração",
    restoring: "Restaurando estrutura anterior…",
    restoreComplete: "Restauração concluída",
    confirmRestoreTitle: "Restaurar a estrutura anterior?",
    confirmRestoreMessage: "Os arquivos rastreados voltarão aos caminhos originais. Arquivos adicionados depois irão para Não Categorizado. Nada será sobrescrito.",
    confirmRestoreQuarantineTitle: "Restaurar da quarentena?",
    confirmRestoreQuarantineMessage: "Os pacotes desta quarentena voltam para onde estavam. Nada será sobrescrito.",
    confirmRecoverTitle: "Concluir esta movimentação?",
    confirmRecoverMessage: "Isto conclui uma movimentação para a quarentena que foi interrompida. Depois você ainda pode restaurar.",
    alreadyRestored: "Já restaurado",
    readyNew: "Novo → Não Categorizado",
    alreadyUncategorized: "Já em Não Categorizado",
    changed: "Alterado",
    missing: "Ausente",
    ambiguous: "Ambíguo",
    duplicatesIntro: "Encontre duplicados reais e diferencie-os de variantes relacionadas de CC sem apagar nada.",
    analyzeDuplicates: "Reanalisar Duplicados",
    analyzingDuplicates: "Analisando fingerprints dos packages…",
    duplicatesReady: "Análise de duplicados concluída",
    duplicatesFailed: "Falha na análise de duplicados",
    duplicateSearch: "Pesquisar resultados de duplicados…",
    allDuplicateTypes: "Todos os resultados",
    exactDuplicate: "Duplicado Exato",
    contentDuplicate: "Duplicado por Conteúdo",
    retexture: "Retexture",
    recategorizedVariant: "Variante Recategorizada",
    relatedVariant: "Variante Relacionada",
    exactGroups: "Grupos Exatos",
    contentGroups: "Grupos por Conteúdo",
    retextures: "Retextures",
    relatedVariants: "Variantes Relacionadas",
    analyzeDuplicatesToBegin: "Analise a pasta de Mods selecionada para encontrar relações de duplicidade.",
    selectDuplicateFinding: "Selecione um resultado para ver por que ele foi detectado.",
    duplicateDetailsTitle: "Detalhes dos Duplicados",
    duplicateDetailsIntro: "Compare os arquivos detectados, previews e evidências antes de realizar qualquer ação.",
    duplicateDetailsSafety: "Nenhum arquivo é alterado durante a revisão dos duplicados.",
    conflictDetailsTitle: "Detalhes dos Conflitos",
    conflictDetailsIntro: "Compare os dois packages, as prévias e as evidências dos recursos antes de decidir como tratar uma sobreposição.",
    conflictDetailsSafety: "Revisar um conflito não altera nenhum package.",
    openLocation: "Abrir Local",
    contentType: "Tipo de Conteúdo",
    contentSource: "Origem",
    fileSize: "Tamanho do Arquivo",
    scriptedContent: "Script",
    yes: "Sim",
    no: "Não",
    duplicateMembers: "Arquivos deste grupo",
    duplicateReason: "Por que foi marcado",
    fileHash: "SHA-256 do arquivo",
    normalizedFingerprint: "Fingerprint normalizado",
    resourceCount: "Quantidade de resources",
    sharedResources: "Resources compartilhados",
    identicalTgiPayloads: "Mesmo TGI + mesmo conteúdo",
    changedSameTgi: "Mesmo TGI + conteúdo diferente",
    sharedStructural: "Resources estruturais compartilhados",
    changedTextures: "Texturas/materiais alterados",
    changedCatalog: "Resources de catálogo alterados",
    evidence: "Evidências",
    exactExplanation: "O arquivo .package inteiro possui o mesmo SHA-256. Esses arquivos são idênticos byte por byte.",
    contentExplanation: "Os containers dos packages diferem, mas o conjunto normalizado de TGIs e hashes dos resources descomprimidos é idêntico.",
    retextureExplanation: "Os resources estruturais coincidem, enquanto texturas ou materiais diferem. É uma variante visual relacionada, não um duplicado para apagar.",
    recategorizedExplanation: "O conteúdo substancial fora do catálogo coincide, enquanto os resources de catálogo diferem. É uma variante recategorizada, não um duplicado para apagar.",
    relatedExplanation: "Os resources estruturais coincidem, mas o restante do conteúdo do package difere. É conteúdo relacionado e requer revisão.",
    unreadablePackages: "Packages não legíveis",
    variantAnalysisTruncated: "A lista de relações entre variantes foi limitada por desempenho.",
    noDuplicateFindings: "Nenhum resultado corresponde à pesquisa e ao filtro atuais.",
    duplicatesNext: "A análise de duplicados é somente leitura. Duplicados confirmados podem ser movidos para uma Quarentena reversível; nada é apagado automaticamente.",
    conflictsIntro: "Compare TGIs compartilhados pelo payload descomprimido e classifique o impacto em vez de tratar toda sobreposição como conflito.",
    analyzeConflicts: "Reanalisar Conflitos",
    analyzingConflicts: "Analisando resources compartilhados…",
    conflictsReady: "Análise de conflitos concluída",
    conflictsFailed: "Falha na análise de conflitos",
    conflictSearch: "Pesquisar resultados de conflitos…",
    allConflictTypes: "Todos os resultados",
    conflictNeedsReview: "Exige revisão",
    conflictOutsideLoad: "Fora das regras de carregamento",
    conflictInactiveOverlap: "Sobreposição inativa de recursos",
    conflictInactiveExplanation: "Pelo menos um package está fora das regras de carregamento do Resource.cfg atual. Esta sobreposição não é um conflito ativo no jogo com a organização atual. Mover os arquivos para pastas carregadas pode mudar isso.",
    conflictInactiveCount: "Não carregados juntos",
    conflictDifferentResources: "Recursos diferentes",
    conflictIdenticalResources: "Recursos idênticos",
    conflictEvidenceLimited: "Os recursos exibidos são uma amostra; os totais incluem todos os recursos compartilhados.",
    conflictPreviewUnavailable: "Prévia indisponível",
    sharedIdentical: "Compartilhado Idêntico",
    visualOverride: "Override Visual",
    catalogOverride: "Override de Catálogo",
    gameplayOverride: "Override de Gameplay",
    scriptConflict: "Conflito de Script",
    textOverride: "Override de Texto",
    potentialConflict: "Conflito Potencial",
    casMorphOverlap: "Sobreposição de Morfologia CAS",
    conflictCasMorphExplanation: "Os packages contêm dados diferentes de morfologia CAS com o mesmo Type, Group e Instance. É necessário revisar, mas isso não comprova que algum mod esteja com defeito.",
    mixedOverride: "Override Misto",
    packagePairs: "Pares de Packages",
    realOverrides: "Exige revisão",
    scriptConflicts: "Script",
    potentialConflicts: "Potenciais",
    analyzeConflictsToBegin: "Analise a pasta de Mods selecionada para inspecionar resources compartilhados.",
    selectConflictFinding: "Selecione um resultado para inspecionar as evidências por resource.",
    conflictReason: "Por que foi classificado",
    conflictSamePayloadExplanation: "Esses packages compartilham um ou mais TGIs com payload descomprimido idêntico. Isso é conteúdo compartilhado, não conflito.",
    conflictVisualExplanation: "O mesmo TGI de resource visual existe nos dois packages, mas o payload descomprimido difere. É uma relação de override visual.",
    conflictCatalogExplanation: "O mesmo TGI de catálogo existe nos dois packages, mas o payload difere. O comportamento ou a categorização de catálogo pode ser sobrescrito.",
    conflictGameplayExplanation: "O mesmo TGI de tuning/gameplay existe nos dois packages, mas o payload difere. A ordem de carregamento pode alterar o comportamento no jogo.",
    conflictScriptExplanation: "O mesmo TGI de assembly/script existe nos dois packages com payload diferente. É uma colisão de script de alto risco.",
    scriptTouchConflict: "Incompatibilidade de Script",
    scriptFamilyCoexistence: "Mesma Família de Mods",
    storeFamilyCoexistence: "The Sims 3 Store",
    conflictStoreFamilyExplanation: "Os dois packages são da The Sims 3 Store. Packages da Store embutem recursos compartilhados (fixes, strings, texturas) e sets, venues e mundos embutem os itens avulsos, então TGIs compartilhados são coexistência por desenho, resolvida pela ordem de carga. É uma nota informativa, não um conflito.",
    conflictScriptFamilyExplanation: "Estes mods de script compartilham uma biblioteca substancial e pertencem à mesma família de mods, feitos para coexistir. É uma nota informativa, não uma incompatibilidade: os toques compartilhados abaixo aparecem só como referência.",
    scriptRiskCoexistence: "Coexistência, informativo",
    conflictScriptTouchExplanation: "Estes mods de script mexem na mesma classe, método ou interação do jogo sem compartilhar recurso. É evidência graduada de possível interferência, não prova de incompatibilidade: os dois scripts ainda podem carregar e coexistir.",
    scriptRiskCollision: "Colisão provável",
    scriptRiskInterference: "Interferência provável",
    scriptRiskPossible: "Possível, revisar",
    scriptEvidenceTitle: "Evidência de script",
    scriptEvidenceNote: "Análise estática apenas: nenhum código de mod foi executado. A ordem de carregamento não resolve necessariamente interferência de script.",
    scriptPureBadge: "Script puro",
    scriptOpDefinesType: "define esta classe",
    scriptOpAssembly: "mesmo nome de assembly",
    scriptOpRedefinesVanilla: "substitui uma assembly vanilla (core mod)",
    scriptOpWritesStatic: "escreve neste campo estático",
    scriptOpReadsStatic: "lê este campo estático",
    scriptOpWritesField: "escreve neste campo",
    scriptOpCalls: "chama este método",
    scriptOpConstructs: "constrói este tipo",
    scriptOpReferences: "mexe nesta classe",
    scriptOpAddsInteraction: "adiciona interações aqui",
    scriptOpRemovesInteraction: "remove interações daqui",
    scriptOpDefinesInteraction: "define esta interação",
    scriptOpSubscribes: "escuta este evento",
    scriptOpDefinesLogical: "declara esta identidade",
    scriptEvidenceSameDefinedType: "Ambos definem a mesma classe",
    scriptEvidenceSharedDefinedType: "Classe de biblioteca compartilhada nos dois",
    scriptEvidenceFamilyCoexistence: "Mesma família de mods: biblioteca compartilhada, feitos para coexistir",
    scriptEvidenceCoreModCollision: "Ambos são core mods que substituem assemblies vanilla",
    scriptEvidenceSameAssembly: "Mesmo nome de assembly, código diferente",
    scriptEvidenceSameLogical: "Mesma identidade declarada",
    scriptEvidenceStaticWrite: "Ambos escrevem no mesmo campo estático",
    scriptEvidenceStaticWriteRead: "Um escreve e o outro lê o mesmo campo estático",
    scriptEvidenceInteractionRemovedAdded: "Um remove interações do objeto em que o outro adiciona",
    scriptEvidenceInteractionBothRemoved: "Ambos removem interações do mesmo objeto",
    scriptEvidenceSameInteractionDef: "Ambos definem a mesma interação",
    scriptEvidenceSharedFieldWrite: "Ambos escrevem no mesmo campo",
    scriptEvidenceSameMethod: "Ambos chamam o mesmo método do jogo",
    scriptEvidenceSameEvent: "Ambos escutam o mesmo evento",
    scriptEvidenceSameClass: "Ambos mexem na mesma classe do jogo",
    scriptOpModifiesVanilla: "core mod alterou este método vanilla",
    scriptOpAddsVanilla: "core mod adiciona este método a uma classe vanilla",
    scriptOpRemovesVanilla: "core mod remove este método vanilla",
    scriptOpOverrides: "sobrescreve este método vanilla",
    scriptEvidenceVanillaBothModified: "Ambos os core mods alteraram o mesmo método vanilla",
    scriptEvidenceVanillaRemovedModified: "Um core mod remove um método vanilla que o outro alterou",
    scriptEvidenceVanillaBothRemoved: "Ambos os core mods removem o mesmo método vanilla",
    scriptEvidenceVanillaBothAdded: "Ambos os core mods adicionam o mesmo método a uma classe vanilla",
    scriptEvidenceVanillaModifiedOverridden: "Core mod alterou um método vanilla que o outro sobrescreve",
    scriptEvidenceVanillaRemovedOverridden: "Core mod remove um método vanilla que o outro sobrescreve",
    scriptEvidenceVanillaModifiedInteraction: "Core mod alterou um método de interação aqui",
    scriptEvidenceVanillaModifiedCalled: "Core mod alterou um método vanilla que o outro chama",
    scriptEvidenceVanillaRemovedCalled: "Core mod remove um método vanilla que o outro chama",
    scriptEvidenceVanillaAddedCalled: "Chama um método que só este core mod fornece",
    scriptEvidenceSameVirtualOverride: "Ambos sobrescrevem o mesmo método vanilla",
    scriptEvidenceVirtualOverrideCalled: "Um sobrescreve um método vanilla que o outro chama",
    scriptExplainDirect: "Sobrescrita direta em {short}: os dois mods substituem o mesmo código do jogo, então só uma versão vence e a outra é sobrescrita em silêncio. Nenhuma configuração resolve isso; escolha um dos dois, ou veja se os autores publicam uma versão combinada ou compatível.",
    scriptExplainAlteredUse: "Chão mudado em {short}: um core mod alterou este método do jogo e o outro mod foi escrito contra o original, então o comportamento aqui pode mudar ou quebrar mesmo com os dois carregando. Não dá para desligar isso dentro do outro mod; procure nas configurações ou na documentação do core mod algo sobre {short} e teste esta área no jogo.",
    scriptExplainShared: "Ponto compartilhado em {short}: os dois mods mexem no mesmo estado ou interação do jogo, então um pode sobrescrever o estado do outro. Se algum dos mods tiver opção de desligar a função que mexe em {short}, desligar de um lado costuma remover este conflito. O Manager não enxerga as configurações dos mods, então procure essa função nas opções dos dois; se não houver essa opção, teste no jogo.",
    scriptExplainWeak: "Nota fraca em {short}: isto é coexistência normal de mods de script (biblioteca compartilhada, escutar o mesmo evento ou uma chamada comum do jogo). Nada para desligar e nada para corrigir.",
    conflictTextExplanation: "O mesmo TGI STBL existe com textos diferentes. É um override de texto/localização.",
    conflictPotentialExplanation: "O mesmo TGI existe com payload diferente, mas a família do resource ainda não está classificada em profundidade suficiente para uma conclusão mais forte.",
    conflictMixedExplanation: "Este par de packages contém várias classes de resources compartilhados com conteúdo diferente.",
    sharedCount: "TGIs compartilhados",
    samePayloadCount: "Payloads idênticos",
    differentPayloadCount: "Payloads diferentes",
    resourceClass: "Classe do resource",
    payloadA: "Payload A",
    payloadB: "Payload B",
    impact: "Impacto",
    noConflictFindings: "Nenhum resultado corresponde à pesquisa e ao filtro atuais.",
    conflictAnalysisTruncated: "A lista de pares de conflito foi limitada por desempenho.",
    resourceCfg: "Resource.cfg",
    resourceCfgWarnings: "Avisos do Resource.cfg",
    loadPriority: "Prioridade de carregamento",
    matchingRule: "Regra correspondente",
    loadOrder: "Ordem de carregamento",
    higherPriorityWins: "A prioridade mais alta do Resource.cfg tem precedência neste par.",
    samePriorityUnknown: "Os dois packages possuem a mesma prioridade no Resource.cfg. A ferramenta não infere qual vence.",
    partialPriorityUnknown: "Apenas um package corresponde ao Resource.cfg. Esse par não provoca conflito de recursos no jogo sob essas regras de carregamento.",
    unmatchedPriorityUnknown: "Nenhum dos packages corresponde ao Resource.cfg. Eles podem estar na pasta analisada sem serem carregados pelo jogo.",
    missingResourceCfg: "Nenhum Resource.cfg foi encontrado na pasta selecionada nem na pasta pai.",
    advancedCfgUnknown: "Este Resource.cfg usa diretivas avançadas de percurso ou condição. O Manager não inferirá um vencedor só pela Priority.",
    likelyHigherPriority: "Prioridade mais alta",
    conflictsNext: "A análise de conflitos por resource está implementada em modo somente leitura.",
  },
  es: {
    manager: "Organizar",
    dashboard: "Limpieza",
    dashboardIntro: "Lo que necesita atención en tu Mods: duplicados, conflictos, archivos que el juego ignora. Sigue las recomendaciones o elige tú, y envía a cuarentena sin borrar nada.",
    dashboardEmpty: "Escanea una carpeta Mods para ver todos los packages y su estado.",
    dashboardColPackage: "Paquete",
    organizeColResources: "Recursos",
    dashboardColFolder: "Carpeta",
    dashboardColType: "Tipo",
    dashboardColSize: "Tamaño",
    dashboardColState: "Estado",
    dashboardQuarantine: "Enviar a Cuarentena",
    dashboardSelected: "seleccionados",
    dashboardFilterProblems: "Necesitan atención",
    dashboardFilterAll: "Todos los packages",
    dashboardStateDuplicate: "Duplicado",
    dashboardStateCollision: "Colisão de Destino",
    reviewCollisionsInCleanup: "Revisar Colisões no Cleanup",
    dashboardStateConflict: "Conflicto",
    dashboardStateUnreadable: "Ilegible",
    dashboardStateStore: "Store cifrado",
    dashboardStateNotLoaded: "No se carga (Resource.cfg)",
    dashboardStateReview: "Necesita revisión",
    dashboardStateOk: "OK",
    dashboardSelectState: "Seleccionar todos",
    recReasonSamePriority: "Misma prioridad que {name}: no está garantizado cuál gana.",
    recReasonGameIgnores: "Pierde contra {name} en los recursos comunes; sus otros recursos siguen cargando.",
    recReasonGameUses: "El juego usa este en los recursos comunes (mayor prioridad que {name}).",
    recReasonKeeperNewest: "Versión más nueva de este archivo.",
    dashboardLoadingTitle: "Carga del juego y Resource.cfg",
    recReasonKeeperWinner: "Gana el conflicto: mayor prioridad de carga.",
    recReasonKeeperChosen: "Elegida por ti.",
    recReasonKeeperFirst: "Primera copia por carpeta.",
    recReasonKeeperOrganized: "Ya está en su carpeta organizada.",
    recReasonKeeperLoaded: "Cargada por el juego con prioridad {priority}.",
    recReasonConflictReview: "Mods diferentes cambian los mismos recursos. Decide cuál quieres.",
    recReasonUnreadable: "Archivo ilegible o dañado.",
    recReasonStore: "Package cifrado de la Store. El juego no lo carga desde Mods.",
    recReasonOverridden: "Totalmente cubierto por {name}, que carga con mayor prioridad. El juego nunca usa este archivo.",
    recReasonExtraCopy: "Copia extra. Se queda la copia en {folder}.",
    recReasonCollision: "Ya existe un archivo diferente con este nombre en el destino. Revisa cuál se queda.",
    recReasonKeepOne: "Se mantiene para que al menos una copia de este paquete quede.",
    applyRecommendations: "Aplicar Recomendaciones",
    recommended: "Recomendado",
    recReview: "Revisar",
    recRemove: "Quitar",
    recKeep: "Se queda",
    dashboardColAction: "Recomendación",
    dashboardSelectExtraCopies: "Seleccionar copias extra",
    confirmDashboardQuarantineTitle: "¿Enviar los packages seleccionados a Cuarentena?",
    dashboardKeepOne: "La selección incluye todas las copias de {name}. Deja al menos una copia.",
    dashboardPending: "Los duplicados y conflictos todavía se están analizando.",
    dashboardQuarantineBlocked: "Algunos packages seleccionados no pueden ir a cuarentena",
    duplicates: "Duplicados",
    conflicts: "Conflictos",
    catalog: "Catálogo",
    converter: "Conversor",
    converterIntro: "Convierte archivos Sims3Pack a .package o .world de forma segura, por separado o en conjunto.",
    restore: "Restaurar",
    language: "Idioma:",
    chooseModsFolder: "Elegir Carpeta de Mods",
    noFolder: "Ninguna carpeta seleccionada.",
    scanCcs: "Analizar CCs",
    clearList: "Limpiar Lista",
    scanning: "Analizando packages…",
    progressStarting: "Preparando análisis…",
    progressScanning: "Analizando packages…",
    progressFingerprinting: "Generando fingerprints…",
    progressIndexing: "Indexando resources…",
    progressComparing: "Comparando candidatos…",
    progressCancelling: "Cancelando…",
    analyzeBefore: "Analiza antes de organizar",
    safetyMessage: "Los packages se clasifican por sus resources reales. Escanear solo lee los archivos: puedes solo ver tu CC. Nada se mueve hasta que revises un plan y lo confirmes.",
    readOnlyStage: "Analiza primero, revisa cada movimiento y luego organiza.",
    packages: "Packages",
    classified: "Clasificados",
    mixed: "Mixtos",
    needsReview: "Requiere Revisión",
    invalid: "Inválidos",
    unknown: "Desconocidos",
    chooseToBegin: "Elige una carpeta de Mods para comenzar.",
    search: "Buscar por nombre, Instance ID o TGI",
    filter: "Filtro",
    allStatuses: "Todos los estados",
    pendingOrganization: "Por organizar",
    selectPackage: "Selecciona un package para ver su clasificación.",
    detectedFrom: "Detectado por",
    category: "Categoría",
    subCategory: "Subcategoría",
    gender: "Género",
    age: "Edad",
    species: "Especie",
    usageCategories: "Categorías del catálogo",
    suggestedDestination: "Destino sugerido",
    resources: "Resources",
    originalPath: "Ruta actual",
    warnings: "Notas para revisión",
    noDestination: "Sin destino automático",
    outsidePackages: "Fuera de Mods/Packages: este archivo se queda donde está y nunca se mueve.",
    noResults: "Ningún package coincide con los filtros actuales.",
    scanComplete: "Análisis completado",
    scanFailed: "Error en el análisis",
    previewPlan: "Ver Plan",
    planning: "Creando plan…",
    planFailed: "Error en el plan",
    selectAllVisible: "Seleccionar Todo",
    selectNoneVisible: "Seleccionar Ninguno",
    selected: "Seleccionados",
    organizationPlan: "Plan de Organización",
    simulationOnly: "Vista previa de seguridad. Nada se moverá hasta elegir Organizar Seleccionados.",
    readyToMove: "Listos",
    collisions: "Colisiones",
    planCollisionsSkipped: "Colisiones para revisar",
    organizationResult: "Resultado de la Organización",
    organizedPackages: "packages organizados",
    duplicatesPending: "duplicados idénticos pendientes de revisión",
    collisionsPending: "colisiones pendientes de revisión",
    reviewDuplicates: "Revisar Duplicados",
    reviewCollisions: "Revisar Colisiones",
    collisionReviewTitle: "Colisiones Omitidas",
    collisionReviewIntro: "Estos packages quedaron intactos porque archivos diferentes apuntan al mismo destino.",
    collisionReviewSafety: "Ningún archivo en colisión fue movido ni sobrescrito.",
    duplicatesSkipped: "Duplicados para revisar",
    duplicateSkipped: "Duplicado idéntico · revisar",
    moveToNotCategorized: "Mantener en su lugar",
    duplicateToReview: "Duplicado · mantener en su lugar",
    collisionToReview: "Colisión · mantener en su lugar",
    blocked: "Bloqueados",
    foldersToCreate: "Carpetas",
    manifestPreview: "Vista previa del registro de restauración",
    reviewBeforeMove: "Revisa todos los cambios antes de organizar.",
    planNothingReadyCollisions: "Nada aquí se puede organizar: todos los paquetes seleccionados chocan con un archivo diferente en su destino, así que todos se quedan donde están.",
    planNothingReady: "Nada aquí se puede organizar: ningún paquete seleccionado está listo para moverse.",
    close: "Cerrar",
    cancel: "Cancelar",
    cancelAnalysis: "Cancelar",
    cancelling: "Cancelando…",
    cancelled: "Análisis cancelado",
    technicalDetails: "Mostrar Detalles Técnicos",
    hideTechnicalDetails: "Ocultar Detalles Técnicos",
    previewLoading: "Cargando thumbnail…",
    previewUnavailable: "Thumbnail no disponible.",
    previewOpenLocation: "Haz clic en la thumbnail para abrir la ubicación del package.",
    technicalDetailsLoading: "Leyendo resources del package…",
    technicalDetailsError: "No se pudieron cargar los detalles técnicos",
    showingResourceLimit: "Mostrando los primeros 500 resources",
    fileSha256: "SHA-256 del archivo",
    dbpfVersion: "Versión DBPF",
    compression: "Compresión",
    diskSize: "Tamaño en disco",
    memorySize: "Tamaño en memoria",
    payloadHash: "SHA-256 del payload",
    resourceTechnicalDetails: "Detalles de los resources",
    meshInformation: "Información de Mesh",
    meshHighestPolycount: "Polycount visible más alto",
    meshHighestVertices: "Vértices en el polycount más alto",
    meshLods: "Polycount por LOD",
    meshResources: "Resources de mesh",
    meshTriangles: "Triángulos",
    meshVertices: "Vértices",
    meshGroups: "Grupos",
    meshShadow: "Sombra",
    meshUnknownLod: "LOD desconocido",
    meshNoData: "No se encontraron datos de mesh GEOM/MLOD/MODL compatibles.",
    meshWarnings: "Notas del análisis de mesh",
    cacheReused: "Caché reutilizada",
    cacheUpdated: "Caché actualizada",
    restoreHistory: "Organizaciones anteriores",
    restoreHistoryHint: "Registros creados al organizar. Elige uno para ver cómo deshacer esa organización.",
    refreshHistory: "Actualizar",
    noRestoreHistory: "No se encontraron registros de organizaciones anteriores para esta carpeta de Mods.",
    invalidManifest: "Registro inválido",
    manifestFiles: "archivos",
    differentRoot: "Otra carpeta de Mods",
    cacheTitle: "Caché de Análisis",
    cacheHint: "La caché de análisis acelera los próximos análisis. Límpiala si los resultados parecen desactualizados; se vuelve a crear en el próximo análisis.",
    cacheNoData: "Sin información de caché.",
    openCacheFolder: "Abrir Caché",
    clearCache: "Limpiar Caché",
    confirmClearCacheTitle: "¿Limpiar la caché de análisis?",
    confirmClearCacheMessage: "Solo se eliminarán los fingerprints en caché. Tus paquetes y registros de restauración no se modificarán.",
    performanceDiagnostics: "Rendimiento",
    scanTime: "Análisis",
    totalTime: "Total",
    hashingTime: "Hashing",
    dbpfReadTime: "Lectura DBPF",
    resourceDecodeTime: "Descompresión/resources",
    comparisonTime: "Comparación",
    cacheEntries: "Elementos en caché",
    cacheSize: "Tamaño de caché",
    openPackageLocation: "Abrir Ubicación del Package",
    classificationReason: "Evidencia de clasificación",
    classificationConfidence: "Confianza de clasificación",
    whyCategory: "¿Por qué esta categoría?",
    whyTechnicalEvidence: "Evidencia técnica",
    whyConfidence: "Confianza {confidence}",
    whySummaryClassified: "{source} identifica este paquete como {category}. La confianza es {confidence} según esa evidencia.",
    whySummaryClassifiedNoSource: "El análisis clasificó este paquete como {category}. La confianza es {confidence} según la evidencia siguiente.",
    whySummaryManual: "Este destino viene de tu revisión manual guardada, no de la clasificación automática.",
    whySummaryMixed: "La evidencia apunta a más de una categoría posible, así que Manager no elegirá automáticamente.",
    whySummaryReview: "La evidencia disponible no es suficientemente sólida o específica para la organización automática.",
    whySummaryUnknown: "El análisis comprobó {checked}, pero no encontró evidencia fiable de categoría.",
    whySummaryInvalid: "Este paquete no se pudo leer con suficiente fiabilidad para clasificarlo. El análisis comprobó {checked}.",
    whyCandidates: "Destinos posibles: {destinations}",
    whyNextReview: "Categorízalo manualmente en el Organizador o crea una regla si este patrón se repite.",
    whyNextInvalid: "Comprueba el archivo fuera de Manager o déjalo fuera de la organización automática.",
    whyCheckedResources: "{count} resources",
    whyCheckedNothing: "el contenido del paquete",
    whySourceManualReview: "Revisión manual",
    whySourceInternalCreator: "Metadatos internos del creador",
    whySourceInternalScriptIdentity: "Identidad interna del script",
    whySourceModName: "Nombre interno del mod",
    whySourceModFolderCompanion: "Paquete compañero en la misma carpeta",
    whySourceNRaasInternal: "Identidad interna NRaas",
    whySourceStblSlider: "Evidencia de slider en STBL",
    creator: "Creador",
    modName: "Nombre del mod",
    gameplayCategory: "Categoría de jugabilidad",
    confidenceHigh: "Alta",
    confidenceMedium: "Media",
    confidenceLow: "Baja",
    confidenceManual: "Manual",
    keptUncategorized: "Mantenidos en su lugar",
    manifestRoot: "Raíz del registro",
    selectedRoot: "Raíz de Mods seleccionada",
    rootMatch: "Las raíces coinciden",
    rootMismatch: "Otra carpeta de Mods — restauración bloqueada",
    intentionalOverride: "Override Intencional",
    markIntentional: "Marcar como Intencional",
    ignoreSession: "Ignorar Esta Sesión",
    markIntentionalHelp: "Guardado para este par exacto de packages (por SHA): el override se trata como intencional y sale de los conteos de conflictos accionables.",
    ignoreSessionHelp: "Oculta este conflicto solo hasta cerrar la app; volverá a aparecer en la próxima sesión.",
    conflictMarkNoFileChange: "Ninguna opción mueve o elimina archivos ni cambia el orden de carga.",
    conflictCorrectionTitle: "Corregir este conflicto",
    conflictCorrectionHelp: "Elige el package que seguirás usando. Se queda en Mods y en el orden de carga; el otro se mueve fuera del camino. Nada se elimina.",
    keepThisOne: "Usar este",
    keptThisOne: "Conservado",
    conflictCorrectionDestination: "Adónde va el otro package",
    conflictCorrectionQuarantine: "Cuarentena (recomendado, reversible)",
    conflictCorrectionQuarantineHelp: "Se mueve fuera de Packages con un manifiesto. Restáuralo cuando quieras en la pestaña Restaurar.",
    conflictCorrectionFolder: "Otra carpeta",
    conflictCorrectionFolderHelp: "Elige una carpeta fuera de Packages (o fuera de Mods) para que deje de cargar. El movimiento queda registrado y se puede deshacer en Estructura.",
    conflictCorrectionChooseFolder: "Elegir carpeta…",
    conflictCorrectionNoFolder: "Aún no se eligió ninguna carpeta.",
    conflictCorrectionInsidePackages: "Esa carpeta está dentro de Packages, así que el package aún podría cargar y entrar en conflicto. Elige Cuarentena o una carpeta fuera de Packages.",
    conflictCorrectionReview: "Revisar corrección",
    conflictCorrectionChooseKeep: "Elige primero qué package se queda.",
    conflictCorrectionInactive: "Corrección no disponible: al menos un lado no carga con el Resource.cfg actual, así que no hay conflicto activo que corregir.",
    conflictCorrectionIdentical: "Corrección no disponible: los recursos compartidos son idénticos, así que ningún lado sobrescribe al otro.",
    conflictCorrectionProtected: "El package a mover está en una carpeta protegida ({folder}). Desprotégela primero.",
    conflictCorrectionReadOnly: "Modo de solo lectura: la corrección de conflictos no puede mover archivos.",
    conflictCorrectionMultiple: "El package a mover también aparece en {count} otro(s) conflicto(s); moverlo también los afecta.",
    confirmConflictCorrectionTitle: "¿Corregir este conflicto?",
    confirmConflictCorrectionMessage: "Conservar: {keep}\nMover: {move}\nDestino: {destination}\nNada se elimina. {reversible}",
    conflictCorrectionReversibleQuarantine: "Reversible en la pestaña Restaurar (historial de cuarentena).",
    conflictCorrectionReversibleFolder: "Registrado en el log de operaciones manuales; deshazlo en Estructura.",
    conflictCorrectionConfirmAction: "Mover el otro package",
    conflictCorrectionDone: "Conflicto corregido: conservado {keep}, movido {move}.",
    conflictCorrectionFailed: "La corrección del conflicto falló",
    applyRecommendationsHelp: "Aplicar Recomendaciones: selecciona las eliminaciones recomendadas por ti — copias duplicadas extra, perdedores de conflicto totalmente sobrescritos por el ganador y packages inválidos/ilegibles — y los mueve a Cuarentena tras la confirmación.",
    dashboardQuarantineHelp: "Enviar a Cuarentena: mueve solo los packages que seleccionaste tú mismo, tras la confirmación. Nada se elimina.",
    clearMark: "Quitar Marca",
    ignoredSession: "Ignorado Esta Sesión",
    selectForQuarantine: "Seleccionar para vista previa de cuarentena",
    previewQuarantine: "Ver Cuarentena",
    keepThisCopy: "Conservar esta copia",
    keptCopy: "Conservada",
    quarantineHint: "Elige la copia que se queda. Las demás van a cuarentena, nunca se borran, y se pueden restaurar en la pestaña Restaurar.",
    quarantinePreviewOnly: "Preflight de cuarentena — revisa los archivos y el destino antes de mover.",
    quarantineRoot: "Destino de cuarentena",
    quarantineReady: "Listos para cuarentena",
    executeQuarantine: "Mover a Cuarentena",
    confirmQuarantineTitle: "¿Mover los duplicados seleccionados a Cuarentena?",
    confirmQuarantineMessage: "Los archivos seleccionados se moverán fuera de Packages tras un nuevo preflight SHA-256. Nada se elimina ni se sobrescribe y los fallos se revierten.",
    quarantineComplete: "Cuarentena completada",
    restoreQuarantine: "Restaurar Cuarentena",
    confirmRestoreQuarantineTitle: "¿Restaurar packages en cuarentena?",
    confirmRestoreQuarantineMessage: "Los packages en cuarentena volverán a sus rutas originales. Nada será sobrescrito.",
    confirmRecoverQuarantineTitle: "¿Recuperar cuarentena interrumpida?",
    confirmRecoverQuarantineMessage: "La cuarentena interrumpida se deshará a sus rutas originales. Nada será sobrescrito.",
    quarantineRestored: "Cuarentena restaurada",
    recoverQuarantine: "Recuperar Cuarentena interrumpida",
    quarantineRecovered: "Recuperación de la Cuarentena completada",
    dependencySkippedLarge: "Recursos demasiado grandes omitidos por seguridad",
    dependencyTruncated: "Se alcanzó el límite de resultados; análisis incompleto",
    manualReview: "Revisión Manual",
    manualDestination: "Destino aprobado",
    saveManualReview: "Guardar Revisión",
    clearManualReview: "Quitar Revisión",
    manualReviewHint: "Usa una carpeta como Sliders\\Rostro o Jugabilidad\\Otros. La decisión se guarda por SHA-256 y nunca modifica el package.",
    manualReviewSaved: "Revisión manual guardada",
    needsCategorization: "Necesita categorización",
    needsCategorizationSummary: "{count} package(s) se pueden categorizar manualmente aquí.",
    categorizationBlockedSummary: "{count} fuera de esta cola (ya organizados, inválidos, fuera de Packages, protegidos o cubiertos por una regla).",
    categorizeSelected: "Organizar seleccionados manualmente ({count})",
    categorizePackage: "Organizar manualmente",
    selectForCategorization: "Seleccionar para categorización manual",
    manualCategorization: "Organización manual",
    manualCategorizationHint: "Elige Carpeta existente o Crear carpeta nueva. Las sugerencias son atajos opcionales. Los packages seleccionados se moverán tras la confirmación.",
    destinationSearch: "Busca destinos existentes, p. ej.: Cabello\\Femenino",
    destinationSuggestions: "Sugerencias de este package",
    destinationChoices: "Destinos existentes",
    finalDestination: "Destino final: {destination}",
    finalDestinationHint: "El plan de organización puede compactar la profundidad si Resource.cfg lo requiere.",
    applyCategorization: "Revisar movimiento manual",
    clearManualCategorization: "Quitar categorización manual",
    categorizationReadOnly: "Modo de solo lectura: la categorización manual no se puede guardar.",
    categorizationRulePrecedence: "Una regla personalizada cubre al menos un package seleccionado y tiene precedencia sobre la categorización manual.",
    categorizationInvalidDestination: "Usa una carpeta relativa dentro de Packages, sin unidad, barra inicial, .. ni caracteres inválidos de Windows.",
    categorizationSaved: "{count} package(s) movidos manualmente.",
    categorizationCleared: "Categorización manual eliminada de {count} package(s).",
    categorizationFailures: "{count} package(s) no se pudieron actualizar: {details}",
    manualBadge: "Manual",
    createNewFolderHint: "Escribe una ruta relativa, p. ej.: Objetos\\Vehículos\\Bicicletas. La carpeta se creará dentro de Packages al mover los packages seleccionados y luego se protegerá automáticamente.",
    newFolderWillBeCreated: "Se creará una nueva carpeta: {destination}",
    manualMoveConfirmSummary: "{ready} listos para mover · {already} ya están allí · {collisions} colisión(es) · {blocked} bloqueados. Destino: {destination}.",
    manualMoveProtected: "Tras mover con éxito, la carpeta exacta de destino se añadirá a las carpetas protegidas.",
    manualMoveProtectedDone: "Carpeta de destino protegida: {folders}.",
    confirmManualMove: "Mover packages seleccionados",
    manualMoveNoReady: "Ningún package seleccionado se puede mover a este destino.",
    clearSelection: "Limpiar Selección",
    navigationFailed: "No se pudo abrir la ubicación",
    savedIntentionalOverride: "Override Intencional Guardado",
    auditReport: "Informe de Auditoría",
    auditReportHint: "Exporta clasificaciones, duplicados, conflictos y decisiones de revisión.",
    exportAuditReport: "Exportar Informe",
    exportingAuditReport: "Exportando informe…",
    auditReportSaved: "Informe de auditoría guardado",
    auditReportFailed: "Error al exportar auditoría",
    openReportFolder: "Abrir Informes",
    reportNotAnalyzed: "No analizado",
    analysisQueued: "Esperando el análisis anterior…",
    analysisStatusLabel: "Estado del análisis",
    analysisStatus_not_run: "No ejecutado",
    analysisStatus_running: "En curso",
    analysisStatus_queued: "En espera",
    analysisStatus_completed: "Completado",
    analysisStatus_cancelled: "Cancelado",
    analysisStatus_failed: "Fallido",
    analysisStatus_cleared: "Borrado de la lista",
    analysisErrorLabel: "Error del análisis",
    reportGeneratedAt: "Generado en",
    reportDecision: "Decisión de revisión",
    confirmRemoveEmptyTitle: "¿Eliminar carpeta vacía?",
    confirmRemoveEmptyMessage: "Solo se eliminará este árbol de carpetas vacías. No se borrará ningún archivo package. Los archivos basura del sistema (desktop.ini, Thumbs.db, .DS_Store) que contenga también pueden eliminarse.",
    removeEmptyFolderAction: "Eliminar Carpeta Vacía",
    structure: "Estructura",
    structureIntro: "Crea carpetas, mueve archivos o carpetas y renombra carpetas dentro de la raíz de Mods seleccionada.",
    structureUp: "Subir",
    createFolder: "Crear Carpeta",
    moveSelected: "Mover Seleccionado",
    renameFolder: "Renombrar Carpeta",
    currentFolder: "Carpeta actual",
    structureChooseRoot: "Elige una carpeta de Mods para administrar su estructura.",
    selectStructureItem: "Selecciona un archivo o una carpeta.",
    targetFolder: "Carpeta de destino",
    newFolderPath: "Ruta de la nueva carpeta",
    newFolderPathHint: "Puedes crear carpetas anidadas, por ejemplo: Creador\\Cabello\\Femenino.",
    newFolderName: "Nuevo nombre de la carpeta",
    createFolderTitle: "Crear carpeta",
    renameFolderTitle: "Renombrar carpeta",
    moveTitle: "Mover elemento",
    createFolderMessage: "La carpeta se creará dentro de la carpeta actual. Se permiten rutas anidadas.",
    renameFolderMessage: "Renombra la carpeta seleccionada. Los destinos existentes nunca se sobrescriben.",
    moveMessage: "Elige otra carpeta dentro de la raíz de Mods seleccionada. Los destinos existentes nunca se sobrescriben.",
    fileType: "Archivo",
    folderType: "Carpeta",
    itemType: "Tipo",
    structureSize: "Tamaño",
    structurePath: "Ruta",
    structureComplete: "Estructura actualizada",
    structureFailed: "Error en la operación de estructura",
    structureNoItems: "Esta carpeta está vacía.",
    openStructureLocation: "Abrir Ubicación",
    manualOperations: "Operaciones manuales de estructura",
    tools: "Herramientas",
    toolsIntro: "Reglas de organización, conversión de Sims3Pack y la caché de análisis.",
    profilesRules: "Perfiles",
    healthResourceCfg: "Salud",
    snapshotsCompare: "Snapshots y Comparación",
    inboxNewCc: "Inbox",
    technicalLab: "Técnico",
    operationHistory: "Historial",
    createRule: "Crear Regla",
    createRuleFromPackage: "Crear una regla a partir de este paquete",
    ruleFromPackageTitle: "Crear una regla a partir de este paquete",
    ruleSendMatchingTo: "Enviar paquetes como este a",
    ruleWhenMatches: "Aplicar a paquetes que tengan:",
    protectedChecklistEmpty: "Analiza tu carpeta Mods para ver las carpetas que puedes proteger.",
    recommended: "recomendado",
    reviewDetailsTitle: "Necesita revisión",
    reviewDetailsIntro: "El Manager no pudo decidir una categoría para este paquete. Envíalo a Manager Review y decide allí, o clasifícalo tú mismo en la pestaña Organizar.",
    reviewReasonGeneric: "El paquete no corresponde a una sola categoría clara.",
    reviewDetailsOutside: "Este paquete está en Overrides (fuera de Packages) y probablemente está bien donde está. Revísalo tú mismo si tienes dudas; el Manager no lo moverá.",
    sendToReview: "Enviar a Manager Review",
    reviewSentNotice: "Enviado a Manager Review: {name}",
    reviewNotMovedNotice: "{name} se queda donde está; está fuera de las carpetas que el Manager organiza.",
    reorganizeTitle: "¿Organizar de nuevo?",
    reorganizeMessage: "La cuarentena liberó {packages} paquete(s) en Manager Review y vació {folders} carpeta(s). ¿Analizar de nuevo y organizar lo que ahora se puede colocar? Verás el plan antes de que se mueva nada.",
    reorganizeAction: "Organizar de Nuevo",
    planToReview: "A Manager Review",
    goesToReview: "Va a Manager Review",
    busyPlanTitle: "Preparando el plan…",
    busyPlanMessage: "Revisando adónde irá cada paquete seleccionado.",
    busyOrganizingTitle: "Organizando paquetes…",
    busyOrganizingMessage: "Moviendo los archivos y guardando el manifiesto de restauración. No cierres el Manager.",
    busyQuarantineTitle: "Procesando la cuarentena…",
    busyQuarantineMessage: "Revisando y moviendo los paquetes seleccionados.",
    busyRestoreTitle: "Restaurando…",
    busyRestoreMessage: "Devolviendo los archivos a donde estaban.",
    busyHealthTitle: "Revisando el Resource.cfg…",
    busyHealthMessage: "Leyendo qué paquetes cargará el juego.",
    healthIntro: "Muestra cómo cargará el juego tu carpeta Mods según el Resource.cfg. Problemas encontrados solo lista problemas de carga/lectura; las carpetas vacías están separadas abajo, como limpieza.",
    healthNoFindings: "No se encontraron problemas. El juego carga todos los paquetes.",
    showFullLoadOrder: "Ver todos los paquetes en orden de carga ({count})",
    loadOrderTitle: "Orden de carga",
    loadOrderSummary: "Todos los paquetes de la raíz seleccionada, mayor prioridad de Resource.cfg primero.",
    loadOrderSearch: "Buscar por ruta",
    loadOrderAll: "Todos los paquetes",
    loadOrderCovered: "Cargados por el juego",
    loadOrderNotCovered: "No cubiertos",
    loadOrderAllPriorities: "Todas las prioridades",
    loadOrderCount: "{count} de {total} paquetes",
    healthOutsideGroup: "{count} package(s) fuera de la raíz seleccionada en {folder}. El Manager no los moverá.",
    healthUnreadableGroup: "{count} package(s) ilegible(s) en {folder}.",
    healthLoading: "Revisando…",
    healthGameLoads: "Cargados por el juego",
    healthPriority: "Prioridad",
    healthRulePackages: "{count} paquetes · línea {line}",
    healthAdvancedCfg: "El Resource.cfg usa directivas avanzadas; el orden mostrado puede no ser exacto.",
    healthNotLoadedDetail: "El juego no cargará este paquete: ninguna línea del Resource.cfg cubre su carpeta.",
    healthUncoveredGroup: "{count} package(s) en {folder} no se cargan: ninguna línea del Resource.cfg cubre esta carpeta/profundidad.",
    healthUncoveredRoot: "raíz de la carpeta Mods",
    healthUncoveredExamples: "Rutas de ejemplo",
    healthAddToResourceCfg: "Añadir a Resource.cfg",
    healthMoveToPackages: "Mover a Packages",
    healthContentPatchDetail: "Parche de contenido de la Store de EA en el lugar equivocado. Pertenece a Documentos\\Electronic Arts\\The Sims 3\\ContentPatch\\, no a Mods, así que no se cuenta como conflicto.",
    healthMoveToContentPatch: "Mover a la carpeta ContentPatch",
    healthContentPatchStat: "ContentPatch en Mods",
    confirmContentPatchTitle: "¿Mover ContentPatch.package?",
    confirmContentPatchMessage: "{source} se moverá a {destination}. La carpeta ContentPatch se creará si no existe. Nada se sobrescribirá.",
    confirmContentPatchIdenticalMessage: "Ya hay un ContentPatch.package idéntico ({size}) en {destination}. Solo se eliminará la copia en Mods ({source}); el archivo de destino permanece.",
    confirmContentPatchReplaceMessage: "Ya existe un ContentPatch.package diferente en {destination} ({destinationSize}, {destinationDate}). Primero se hará una copia de seguridad junto a él y luego se reemplazará por {source} ({sourceSize}, {sourceDate}).",
    contentPatchMovedNotice: "ContentPatch.package movido a la carpeta ContentPatch.",
    notEligibleContentPatch: "Parche de contenido de la Store de EA: usa Limpieza > Problemas Encontrados para moverlo a la carpeta ContentPatch.",
    healthCfgFixUnavailable: "Edición de Resource.cfg no disponible: {reason}",
    healthMoveUnavailable: "Movimiento no disponible: {reason}",
    healthFixReason_missing_cfg: "no se encontró Resource.cfg.",
    healthFixReason_advanced_cfg: "Resource.cfg usa directivas avanzadas Scan/Select/End/StopScan.",
    healthFixReason_too_deep: "los packages están anidados más allá de 12 niveles de carpeta.",
    healthFixReason_no_new_patterns: "los patrones necesarios ya existen.",
    healthFixReason_root_files: "los packages están directamente en la raíz.",
    healthFixReason_standard_folder: "Packages/Overrides se quedan donde están; añade líneas más profundas a Resource.cfg.",
    healthFixReason_outside_root: "la carpeta está fuera de la raíz seleccionada.",
    healthFixReason_protected: "la carpeta está protegida.",
    healthFixReason_collisions: "{count} colisión(es) en el destino, por ejemplo {example}.",
    healthFixReason_read_only: "el Manager está en modo de solo lectura.",
    confirmAddResourceCfgTitle: "¿Añadir carpeta a Resource.cfg?",
    confirmAddResourceCfgMessage: "Estas líneas exactas se añadirán a Resource.cfg. Antes se creará una copia de seguridad con fecha/hora junto a él:\n\n{lines}",
    confirmMoveUncoveredTitle: "¿Mover carpeta a Packages?",
    confirmMoveUncoveredMessage: "{count} package(s) en {folder} se moverán a {destination}. Nada se sobrescribirá; las colisiones bloquean el movimiento.",
    healthUnreadableDetail: "No se pudo leer (archivo dañado o cifrado de la EA Store).",
    healthOutsideDetail: "Fuera de Mods\\Packages: el Manager no lo moverá.",
    healthEmptyFolderDetail: "Árbol de carpetas vacías",
    healthEmptyFolderProtected: "Carpeta protegida — se conserva",
    healthEmptyFoldersHint: "Solo limpieza: estas carpetas no afectan la carga del juego. Las carpetas vacías anidadas se agrupan bajo su carpeta principal.",
    healthEmptyFoldersNone: "No hay carpetas vacías.",
    healthEmptyFoldersProtectedCount: "Se conservarán {count} carpeta(s) vacía(s) protegida(s).",
    removeAllEmptyFolders: "Eliminar todas las carpetas vacías",
    healthEmptyRemoved: "{count} carpeta(s) vacía(s) eliminada(s).",
    healthEmptyNoneRemoved: "No se eliminó ninguna carpeta vacía. Se conservaron las protegidas o las que ya no están vacías.",
    confirmRemoveEmptyFoldersTitle: "¿Eliminar todas las carpetas vacías?",
    confirmRemoveEmptyFoldersMessage: "Se eliminarán {count} árbol(es) de carpetas vacías. No se borrará ningún archivo package. Los archivos basura del sistema (desktop.ini, Thumbs.db, .DS_Store) que contengan también pueden eliminarse. Las carpetas protegidas se conservan.",
    protectedPackage: "Se queda donde está: dentro de la carpeta protegida {folder}.",
    ruleSendsTo: "La regla personalizada {rule} lo envía a {destination}.",
    protectedStatus: "Protegido",
    storeOutsidePackages: "Lote/mundo de la Store, fuera de Packages",
    protectedCount: "Protege {count} paquetes del último análisis",
    ruleMatchCount: "coincide con {count} paquetes",
    protectedOutsideRoot: "Elige una carpeta dentro de la carpeta Mods seleccionada.",
    chooseEllipsis: "Elegir…",
    organizationTools: "Organización",
    protectedFoldersHint: "Los paquetes dentro de estas carpetas se quedan donde están al organizar. Un nombre como NRaas protege esa carpeta en cualquier lugar dentro de Mods.",
    advancedOptions: "Opciones avanzadas",
    saveSettings: "Guardar",
    quarantineHistory: "Paquetes en cuarentena",
    quarantineHistoryHint: "Paquetes retirados por Limpieza. Devuélvelos a su lugar original o termina un movimiento interrumpido.",
    noQuarantineHistory: "Aún no se envió nada a la cuarentena.",
    quarantineStatusComplete: "En cuarentena",
    quarantineStatusRestored: "Restaurado",
    quarantineStatusInterrupted: "Interrumpido",
    quarantineStatusRolledBack: "Cancelado, no se movió nada",
    restoreRecordAction: "Restaurar",
    deleteHistoryRecord: "Eliminar registro",
    confirmDeleteRestoreRecordTitle: "¿Eliminar este registro de organización?",
    confirmDeleteRestoreRecordMessage: "Solo se eliminará este registro del historial. Tus paquetes y archivos se quedan donde están, pero esta organización ya no podrá deshacerse desde el Manager.",
    confirmDeleteQuarantineRecordTitle: "¿Eliminar este registro de cuarentena?",
    confirmDeleteQuarantineRecordMessage: "Solo se eliminará este registro del historial. Los paquetes permanecerán en la carpeta de cuarentena, pero el Manager ya no los mostrará ni restaurará desde esta pantalla.",
    deleteRecordUnavailableInterrupted: "Este registro es necesario para recuperar una operación interrumpida.",
    deletingHistoryRecord: "Eliminando registro del historial…",
    historyRecordDeleted: "Registro del historial eliminado",
    restoreStatusComplete: "Completada",
    restoreStatusRestored: "Restaurada",
    restoreStatusRolledBack: "Revertida",
    restoreStatusPending: "Pendiente",
    restoreStatusInterrupted: "Interrumpida",
    toolsHelp_profiles: "Elige adónde deben ir ciertos paquetes. Las reglas van antes que las categorías automáticas.",
    toolsHelp_technical: "Convierte archivos .Sims3Pack en archivos .package o .world con nombres legibles.",
    compressTools: "Comprimir",
    toolsHelp_compress: "Comprime resources almacenados con RefPack, como s3pe y el Splitter.",
    technicalTools: "Técnico",
    toolsHelp_snapshots: "Captura el estado de la carpeta Mods y compara después qué cambió.",
    toolsHelp_inbox: "Analiza CC nuevo antes de que entre en Mods e impórtalo con seguridad.",
    toolsHelp_techsearch: "Busca por type, group, instance o SHA, compara packages e inspecciona dependencias.",
    toolsHelp_mesh: "Inspecciona el polycount de las meshes por LOD y encuentra meshes pesadas sin LOD ligero, solo lectura.",
    meshAnalyzer: "Mesh Analyzer",
    meshAnalyzerHint: "Análisis de solo lectura del polycount de cada paquete con meshes GEOM/MLOD/MODL, del más pesado al más ligero. Nada se modifica.",
    meshAnalyze: "Analizar Meshes",
    meshSortWeight: "Ordenar por peso",
    meshSortName: "Ordenar por nombre",
    meshHeavyNoLowLod: "Pesada, sin LOD bajo",
    meshMorphs: "Morphs",
    meshBones: "Bones",
    meshUvChannels: "Canales UV",
    meshNoResults: "Aún no hay análisis de mesh. Elige Analizar Meshes.",
    meshSummary: "{withMeshes} de {scanned} paquetes tienen meshes · {heavy} pesadas sin LOD bajo",
    snapshotHint: "Captura el estado de la carpeta Mods y compara después qué se añadió, eliminó, modificó o movió.",
    inboxHint: "Analiza CC recién descargado antes de que entre en Mods. La importación copia a Packages/New CC, nunca sobrescribe y guarda un manifiesto.",
    noSnapshots: "Aún no hay snapshots para esta carpeta Mods.",
    packagesWord: "packages",
    duplicateInMods: "Ya está en Mods (archivo idéntico)",
    conflictInMods: "Comparte resources cambiados con Mods (posible conflicto)",
    importDone: "{count} package(s) importado(s) a Packages/New CC.",
    addTag: "Añadir",
    tagPlaceholder: "Nueva etiqueta",
    removeTag: "Eliminar etiqueta",
    destinationPrefixExample: "p. ej.: CC\\2026",
    customRulesHint: "Opcional. Usa una regla solo cuando quieras que ciertos paquetes vayan a un destino distinto del automático \u2014 por ejemplo, cabellos cuyo nombre contiene el nombre de un creador, enviados a Cabello\\Favoritos. El paquete debe coincidir con todos los campos llenos; los campos vacíos se ignoran. Las reglas también sirven para paquetes que el análisis no pudo clasificar. El nombre de la regla es solo una etiqueta opcional para identificarla.",
    ruleDetected: "Recurso detectado",
    ruleDestinationExample: "p. ej.: Cabello\\Favoritos",
    existingFolder: "Carpeta existente",
    createNewFolder: "Crear carpeta nueva",
    ruleDestinationNewExample: "p. ej.: Creadora\\Cabello\\Favoritos",
    ruleDestinationNewHint: "La carpeta se creará dentro de Packages cuando esta regla mueva paquetes; guardar la regla aún no la crea.",
    ruleDestinationChooseExisting: "Elige un destino existente o cambia a Crear carpeta nueva.",
    ruleDestinationRequired: "Elige o escribe una carpeta de destino.",
    ruleCategoryExample: "p. ej.: Cabello",
    ruleSubcategoryExample: "p. ej.: Vello Facial",
    protectedFoldersTitle: "No mover estas carpetas",
    protectedFoldersManage: "Gestionar",
    protectedFoldersButton: "Gestionar Carpetas Protegidas",
    protectedFoldersNone: "Aún no hay carpetas protegidas",
    protectedFoldersMore: "+{count} más",
    expandAll: "Expandir todo",
    collapseAll: "Contraer todo",
    expandFolder: "Expandir {folder}",
    collapseFolder: "Contraer {folder}",
    protectedTreeCount: "{count} paquetes",
    protectedTreeCountOne: "1 paquete",
    protectedTreeDirectCount: "{count} aquí",
    protectedTreeInherited: "heredado",
    protectedTreeByName: "por nombre",
    protectedTreeNotInScan: "fuera del análisis",
    protectedTreeNoMatches: "Ninguna carpeta coincide con la búsqueda.",
    protectFolder: "Proteger {folder} y todo su contenido",
    unprotectFolder: "Dejar de proteger {folder}",
    protectedByAncestor: "Protegido por {folder}. Desmarca esa carpeta para quitar esta protección.",
    protectedByName: "Protegido por el nombre {name}, dondequiera que aparezca dentro de Mods.",
    partiallyProtectedFolder: "Algunas carpetas internas están protegidas. Marca para proteger {folder} por completo.",
    protectedPackagesCount: "{count} paquetes protegidos",
    protectedPackagesCountOne: "1 paquete protegido",
    emptyRules: "Aún no hay reglas personalizadas.",
    cacheSummary: "{count} paquetes en caché · {size}",
    workspaceSettings: "Configuración del Workspace",
    readOnlyMode: "Modo de solo lectura",
    activeProfile: "Perfil activo",
    profileName: "Nombre del perfil",
    addProfile: "Añadir Perfil",
    destinationPrefix: "Prefijo de destino",
    saveProfile: "Guardar Perfil",
    deleteProfile: "Eliminar Perfil",
    confirmDeleteProfileTitle: "¿Eliminar este perfil?",
    confirmDeleteProfileMessage: "Sus reglas personalizadas y carpetas protegidas se eliminarán con él. Los packages no se modifican.",
    confirmDeleteRuleTitle: "¿Eliminar esta regla?",
    confirmDeleteRuleMessage: "La regla personalizada se eliminará. Los packages no se modifican.",
    deleteRule: "Eliminar Regla",
    confirmImportTitle: "¿Importar packages seleccionados?",
    confirmImportMessage: "Los packages seleccionados se importarán según la vista previa. Nada será sobrescrito.",
    protectedFolders: "Carpetas Protegidas",
    chooseProtectedFolder: "Elige una carpeta para proteger",
    customRules: "Reglas Personalizadas",
    add: "Añadir",
    ruleName: "Nombre de la regla",
    ruleNameExample: "p. ej.: Cabello de la creadora",
    nameContains: "Nombre contiene",
    pathContains: "Ruta contiene",
    destination: "Destino",
    addRule: "Añadir Regla",
    anyCategory: "Cualquier categoría",
    anySubCategory: "Cualquier subcategoría",
    anyDetected: "Cualquier recurso detectado",
    ruleMatches: "packages coinciden",
    ruleShadowed: "ya capturados por una regla anterior",
    ruleCatchAll: "Sin criterios: esta regla alcanza todos los packages clasificados.",
    ruleCatchAllConfirm: "Esta regla no tiene criterios y alcanzará todos los packages clasificados. ¿Guardarla de todos modos?",
    editRule: "Editar",
    saveRule: "Guardar Regla",
    cancelEdit: "Cancelar",
    moveRuleUp: "Subir (mayor prioridad)",
    moveRuleDown: "Bajar (menor prioridad)",
    analyzeHealth: "Analizar de Nuevo",
    resourceCfgViewer: "Resource.cfg y orden de carga",
    healthFindings: "Problemas encontrados",
    createSnapshot: "Crear Snapshot",
    snapshots: "Snapshots",
    compareFolders: "Comparar Dos Carpetas de Mods",
    chooseFolder: "Elegir Carpeta",
    compare: "Comparar",
    chooseInbox: "Elegir Carpeta Inbox",
    analyzeInbox: "Analizar Inbox",
    previewImport: "Ver Importación",
    importNewCc: "Importar a New CC",
    packageMetadata: "Metadatos del paquete",
    tags: "Etiquetas",
    saveMetadata: "Guardar Metadatos",
    advancedSearch: "Búsqueda Técnica Avanzada",
    searchAction: "Buscar",
    sideBySideCompare: "Comparar Packages Lado a Lado",
    analyzeDependencies: "Analizar Dependencias",
    beforeAfterTree: "Antes → Después",
    undoLast: "Deshacer Última",
    emptyFolders: "Carpetas vacías",
    uncoveredPackages: "No cubiertos por Resource.cfg",
    outsidePackages: "Packages fuera de la raíz seleccionada",
    readablePackages: "Packages legibles",
    loadOrderViewer: "Orden de carga",
    snapshotCreated: "Snapshot creado",
    snapshotCompare: "Comparar con actual",
    addedFiles: "Añadidos",
    removedFiles: "Eliminados",
    modifiedFiles: "Modificados",
    movedFiles: "Movidos",
    inboxSource: "Origen de Inbox",
    noInbox: "Ninguna carpeta Inbox seleccionada.",
    importReady: "Vista previa de importación lista",
    technicalSearchHelp: "Usa type:, group:, instance:, sha: o texto libre.",
    dependenciesConservative: "Solo se muestran referencias TGI exactas incrustadas en resources conocidos por contener referencias.",
    readOnlyEnabled: "Modo de solo lectura activado",
    readOnlyDisabled: "Modo de solo lectura desactivado",
    profileSaved: "Perfil guardado",
    metadataSaved: "Metadatos guardados",
    exportSaved: "Exportación guardada",
    noData: "Sin datos.",
    removeEmptyFolder: "Eliminar Carpeta Vacía",

    organizeSelected: "Organizar Seleccionados",
    alreadyOrganized: "Ya organizado",
    collisionSame: "Ya existe un archivo idéntico",
    collisionDifferent: "Ya existe un archivo diferente",
    current: "Actual",
    proposed: "Propuesto",
    noFoldersNeeded: "No es necesario crear carpetas nuevas.",
    selectedEligible: "aptos seleccionados",
    selectedManual: "manuales seleccionados",
    notEligible: "No apto para organización automática",
    notEligibleInvalid: "No apto: paquete no válido o ilegible.",
    notEligibleOutside: "No apto: fuera de Mods\\Packages.",
    notEligibleMixed: "No apto: el contenido mixto necesita revisión manual.",
    notEligibleNeedsReview: "No apto: necesita revisión antes de la organización automática.",
    notEligibleUnknown: "No apto: no se pudo clasificar.",
    notEligibleConfidence: "No apto: la confianza de clasificación no es alta.",
    notEligibleNoDestination: "No apto: no se determinó ningún destino.",
    executing: "Organizando packages seleccionados…",
    executionComplete: "Organización completada",
    executionNoChanges: "No era necesario mover archivos",
    executionRolledBack: "La organización falló y fue revertida",
    confirmOrganizeTitle: "¿Organizar los packages seleccionados?",
    confirmOrganizeMessage: "Se guardará un registro de restauración antes de cualquier movimiento. Ningún archivo sobrescribirá un destino existente.",
    restoreIntro: "Elige un registro de una organización anterior para ver exactamente lo que se deshará antes de modificar archivos.",
    chooseManifest: "Elegir registro de restauración",
    noManifest: "Ningún registro de restauración seleccionado.",
    previewRestore: "Ver Restauración",
    restorePreviewSummary: "Vista previa de restauración",
    restorePreviewSafety: "Revisa todos los cambios antes de restaurar. Nada será sobrescrito.",
    executeRestore: "Restaurar Estructura",
    tracked: "Rastreados",
    readyToRestore: "Listos",
    newFiles: "Archivos Nuevos",
    restorePreviewing: "Analizando registro de restauración…",
    restoreReady: "Vista previa de restauración lista",
    restoreFailed: "Error de restauración",
    restoring: "Restaurando estructura anterior…",
    restoreComplete: "Restauración completada",
    confirmRestoreTitle: "¿Restaurar la estructura anterior?",
    confirmRestoreMessage: "Los archivos rastreados volverán a sus rutas originales. Los archivos añadidos después irán a Sin categorizar. Nada será sobrescrito.",
    confirmRestoreQuarantineTitle: "¿Restaurar desde la cuarentena?",
    confirmRestoreQuarantineMessage: "Los paquetes de esta cuarentena vuelven a donde estaban. Nada será sobrescrito.",
    confirmRecoverTitle: "¿Terminar este movimiento?",
    confirmRecoverMessage: "Esto termina un movimiento a la cuarentena que se interrumpió. Después aún puedes restaurar.",
    alreadyRestored: "Ya restaurado",
    readyNew: "Nuevo → Sin categorizar",
    alreadyUncategorized: "Ya en Sin categorizar",
    changed: "Modificado",
    missing: "Ausente",
    ambiguous: "Ambiguo",
    duplicatesIntro: "Encuentra duplicados reales y distínguelos de variantes relacionadas de CC sin eliminar nada.",
    analyzeDuplicates: "Volver a analizar duplicados",
    analyzingDuplicates: "Analizando fingerprints de los packages…",
    duplicatesReady: "Análisis de duplicados completado",
    duplicatesFailed: "Error en el análisis de duplicados",
    duplicateSearch: "Buscar por nome, Instance ID ou TGI",
    allDuplicateTypes: "Todos los resultados",
    exactDuplicate: "Duplicado Exacto",
    contentDuplicate: "Duplicado por Contenido",
    retexture: "Retexture",
    recategorizedVariant: "Variante Recategorizada",
    relatedVariant: "Variante Relacionada",
    exactGroups: "Grupos Exactos",
    contentGroups: "Grupos por Contenido",
    retextures: "Retextures",
    relatedVariants: "Variantes Relacionadas",
    analyzeDuplicatesToBegin: "Analiza la carpeta de Mods seleccionada para encontrar relaciones de duplicidad.",
    selectDuplicateFinding: "Selecciona un resultado para ver por qué fue detectado.",
    duplicateDetailsTitle: "Detalles de Duplicados",
    duplicateDetailsIntro: "Compara los archivos detectados, vistas previas y evidencias antes de realizar cualquier acción.",
    duplicateDetailsSafety: "Ningún archivo se modifica durante la revisión de duplicados.",
    conflictDetailsTitle: "Detalles de Conflictos",
    conflictDetailsIntro: "Compara ambos packages, vistas previas y evidencias de recursos antes de decidir cómo tratar una superposición.",
    conflictDetailsSafety: "Revisar un conflicto no modifica ningún package.",
    openLocation: "Abrir Ubicación",
    contentType: "Tipo de Contenido",
    contentSource: "Origen",
    fileSize: "Tamaño del Archivo",
    scriptedContent: "Script",
    yes: "Sí",
    no: "No",
    duplicateMembers: "Archivos de este grupo",
    duplicateReason: "Por qué fue marcado",
    fileHash: "SHA-256 del archivo",
    normalizedFingerprint: "Fingerprint normalizado",
    resourceCount: "Cantidad de resources",
    sharedResources: "Resources compartidos",
    identicalTgiPayloads: "Mismo TGI + mismo contenido",
    changedSameTgi: "Mismo TGI + contenido diferente",
    sharedStructural: "Resources estructurales compartidos",
    changedTextures: "Texturas/materiales modificados",
    changedCatalog: "Resources de catálogo modificados",
    evidence: "Evidencias",
    exactExplanation: "El archivo .package completo tiene el mismo SHA-256. Estos archivos son idénticos byte por byte.",
    contentExplanation: "Los contenedores de los packages difieren, pero el conjunto normalizado de TGIs y hashes de los resources descomprimidos es idéntico.",
    retextureExplanation: "Los resources estructurales coinciden mientras las texturas o materiales difieren. Es una variante visual relacionada, no un duplicado para eliminar.",
    recategorizedExplanation: "El contenido sustancial fuera del catálogo coincide mientras los resources de catálogo difieren. Es una variante recategorizada, no un duplicado para eliminar.",
    relatedExplanation: "Los resources estructurales coinciden, pero el resto del contenido del package difiere. Es contenido relacionado y requiere revisión.",
    unreadablePackages: "Packages no legibles",
    variantAnalysisTruncated: "La lista de relaciones entre variantes fue limitada por rendimiento.",
    noDuplicateFindings: "Ningún resultado coincide con la búsqueda y el filtro actuales.",
    duplicatesNext: "El análisis de duplicados es de solo lectura. Los duplicados confirmados pueden moverse a una Cuarentena reversible; nada se elimina automáticamente.",
    conflictsIntro: "Compara TGIs compartidos por el payload descomprimido y clasifica el impacto en lugar de tratar cada coincidencia como conflicto.",
    analyzeConflicts: "Volver a analizar conflictos",
    analyzingConflicts: "Analizando resources compartidos…",
    conflictsReady: "Análisis de conflictos completado",
    conflictsFailed: "Error en el análisis de conflictos",
    conflictSearch: "Buscar resultados de conflictos…",
    allConflictTypes: "Todos los resultados",
    conflictNeedsReview: "Requiere revisión",
    conflictOutsideLoad: "Fuera de las reglas de carga",
    conflictInactiveOverlap: "Superposición de recursos inactiva",
    conflictInactiveExplanation: "Al menos un package está fuera de las reglas de carga del Resource.cfg actual. Esta superposición no es un conflicto activo en el juego con las carpetas actuales. Mover los archivos a carpetas cargadas podría cambiarlo.",
    conflictInactiveCount: "No cargados juntos",
    conflictDifferentResources: "Recursos diferentes",
    conflictIdenticalResources: "Recursos idénticos",
    conflictEvidenceLimited: "Los recursos mostrados son una muestra; los totales incluyen todos los recursos compartidos.",
    conflictPreviewUnavailable: "Vista previa no disponible",
    sharedIdentical: "Compartido Idéntico",
    visualOverride: "Override Visual",
    catalogOverride: "Override de Catálogo",
    gameplayOverride: "Override de Gameplay",
    scriptConflict: "Conflicto de Script",
    textOverride: "Override de Texto",
    potentialConflict: "Conflicto Potencial",
    casMorphOverlap: "Superposición de Morfología CAS",
    conflictCasMorphExplanation: "Los packages contienen datos distintos de morfología CAS con el mismo Type, Group e Instance. Requiere revisión, pero no demuestra por sí solo que algún mod esté dañado.",
    mixedOverride: "Override Mixto",
    packagePairs: "Pares de Packages",
    realOverrides: "Requiere revisión",
    scriptConflicts: "Script",
    potentialConflicts: "Potenciales",
    analyzeConflictsToBegin: "Analiza la carpeta de Mods seleccionada para inspeccionar resources compartidos.",
    selectConflictFinding: "Selecciona un resultado para inspeccionar sus evidencias por resource.",
    conflictReason: "Por qué fue clasificado",
    conflictSamePayloadExplanation: "Estos packages comparten uno o más TGIs con payload descomprimido idéntico. Es contenido compartido, no un conflicto.",
    conflictVisualExplanation: "El mismo TGI de resource visual existe en ambos packages, pero el payload descomprimido es diferente. Es una relación de override visual.",
    conflictCatalogExplanation: "El mismo TGI de catálogo existe en ambos packages, pero el payload es diferente. El comportamiento o la categorización del catálogo puede quedar sobrescrito.",
    conflictGameplayExplanation: "El mismo TGI de tuning/gameplay existe en ambos packages, pero el payload es diferente. El orden de carga puede cambiar el comportamiento del juego.",
    conflictScriptExplanation: "El mismo TGI de assembly/script existe en ambos packages con un payload diferente. Es una colisión de script de alto riesgo.",
    scriptTouchConflict: "Incompatibilidad de Script",
    scriptFamilyCoexistence: "Misma Familia de Mods",
    storeFamilyCoexistence: "The Sims 3 Store",
    conflictStoreFamilyExplanation: "Ambos paquetes son de The Sims 3 Store. Los paquetes de la Store incrustan recursos compartidos (fixes, strings, texturas) y los sets, venues y mundos incrustan los objetos sueltos, así que los TGI compartidos son coexistencia por diseño, resuelta por el orden de carga. Es una nota informativa, no un conflicto.",
    conflictScriptFamilyExplanation: "Estos mods de script comparten una biblioteca sustancial y pertenecen a la misma familia de mods, diseñados para coexistir. Es una nota informativa, no una incompatibilidad: los toques compartidos siguientes se muestran solo como referencia.",
    scriptRiskCoexistence: "Coexistencia, informativo",
    conflictScriptTouchExplanation: "Estos mods de script tocan la misma clase, método o interacción del juego sin compartir un recurso. Es evidencia graduada de posible interferencia, no prueba de incompatibilidad: ambos scripts aún pueden cargar y coexistir.",
    scriptRiskCollision: "Colisión probable",
    scriptRiskInterference: "Interferencia probable",
    scriptRiskPossible: "Posible, revisar",
    scriptEvidenceTitle: "Evidencia de script",
    scriptEvidenceNote: "Solo análisis estático: no se ejecutó código de ningún mod. El orden de carga no resuelve necesariamente la interferencia de script.",
    scriptPureBadge: "Script puro",
    scriptOpDefinesType: "define esta clase",
    scriptOpAssembly: "mismo nombre de assembly",
    scriptOpRedefinesVanilla: "reemplaza un assembly vanilla (core mod)",
    scriptOpWritesStatic: "escribe en este campo estático",
    scriptOpReadsStatic: "lee este campo estático",
    scriptOpWritesField: "escribe en este campo",
    scriptOpCalls: "llama a este método",
    scriptOpConstructs: "construye este tipo",
    scriptOpReferences: "toca esta clase",
    scriptOpAddsInteraction: "añade interacciones aquí",
    scriptOpRemovesInteraction: "elimina interacciones de aquí",
    scriptOpDefinesInteraction: "define esta interacción",
    scriptOpSubscribes: "escucha este evento",
    scriptOpDefinesLogical: "declara esta identidad",
    scriptEvidenceSameDefinedType: "Ambos definen la misma clase",
    scriptEvidenceSharedDefinedType: "Clase de biblioteca compartida en ambos",
    scriptEvidenceFamilyCoexistence: "Misma familia de mods: biblioteca compartida, diseñados para coexistir",
    scriptEvidenceCoreModCollision: "Ambos son core mods que reemplazan assemblies vanilla",
    scriptEvidenceSameAssembly: "Mismo nombre de assembly, código diferente",
    scriptEvidenceSameLogical: "Misma identidad declarada",
    scriptEvidenceStaticWrite: "Ambos escriben en el mismo campo estático",
    scriptEvidenceStaticWriteRead: "Uno escribe y el otro lee el mismo campo estático",
    scriptEvidenceInteractionRemovedAdded: "Uno elimina interacciones del objeto donde el otro añade",
    scriptEvidenceInteractionBothRemoved: "Ambos eliminan interacciones del mismo objeto",
    scriptEvidenceSameInteractionDef: "Ambos definen la misma interacción",
    scriptEvidenceSharedFieldWrite: "Ambos escriben en el mismo campo",
    scriptEvidenceSameMethod: "Ambos llaman al mismo método del juego",
    scriptEvidenceSameEvent: "Ambos escuchan el mismo evento",
    scriptEvidenceSameClass: "Ambos tocan la misma clase del juego",
    scriptOpModifiesVanilla: "el core mod alteró este método vanilla",
    scriptOpAddsVanilla: "el core mod añade este método a una clase vanilla",
    scriptOpRemovesVanilla: "el core mod elimina este método vanilla",
    scriptOpOverrides: "sobrescribe este método vanilla",
    scriptEvidenceVanillaBothModified: "Ambos core mods alteraron el mismo método vanilla",
    scriptEvidenceVanillaRemovedModified: "Un core mod elimina un método vanilla que el otro alteró",
    scriptEvidenceVanillaBothRemoved: "Ambos core mods eliminan el mismo método vanilla",
    scriptEvidenceVanillaBothAdded: "Ambos core mods añaden el mismo método a una clase vanilla",
    scriptEvidenceVanillaModifiedOverridden: "El core mod alteró un método vanilla que el otro sobrescribe",
    scriptEvidenceVanillaRemovedOverridden: "El core mod elimina un método vanilla que el otro sobrescribe",
    scriptEvidenceVanillaModifiedInteraction: "El core mod alteró un método de interacción aquí",
    scriptEvidenceVanillaModifiedCalled: "El core mod alteró un método vanilla que el otro llama",
    scriptEvidenceVanillaRemovedCalled: "El core mod elimina un método vanilla que el otro llama",
    scriptEvidenceVanillaAddedCalled: "Llama un método que solo este core mod proporciona",
    scriptEvidenceSameVirtualOverride: "Ambos sobrescriben el mismo método vanilla",
    scriptEvidenceVirtualOverrideCalled: "Uno sobrescribe un método vanilla que el otro llama",
    scriptExplainDirect: "Sobrescritura directa en {short}: ambos mods reemplazan el mismo código del juego, así que solo una versión gana y la otra queda sobrescrita en silencio. Ninguna configuración lo resuelve; elige uno de los dos, o mira si los autores publican una versión combinada o compatible.",
    scriptExplainAlteredUse: "Terreno cambiado en {short}: un core mod alteró este método del juego y el otro mod fue escrito contra el original, así que el comportamiento aquí puede cambiar o romperse aunque ambos carguen. No se puede desactivar dentro del otro mod; busca en la configuración o documentación del core mod algo sobre {short} y prueba esta área en el juego.",
    scriptExplainShared: "Punto compartido en {short}: ambos mods tocan el mismo estado o interacción del juego, así que uno puede sobrescribir el estado del otro. Si alguno de los mods tiene una opción para desactivar la función que toca {short}, desactivarla de un lado suele eliminar este conflicto. El Manager no puede ver la configuración de los mods, así que busca esa función en las opciones de ambos; si no existe esa opción, pruébalo en el juego.",
    scriptExplainWeak: "Nota débil en {short}: esto es coexistencia normal de mods de script (biblioteca compartida, escuchar el mismo evento o una llamada común del juego). Nada que desactivar y nada que corregir.",
    conflictTextExplanation: "El mismo TGI STBL existe con textos diferentes. Es un override de texto/localización.",
    conflictPotentialExplanation: "El mismo TGI existe con un payload diferente, pero la familia del resource todavía no está clasificada con suficiente profundidad para una conclusión más fuerte.",
    conflictMixedExplanation: "Este par de packages contiene varias clases de resources compartidos con contenido diferente.",
    sharedCount: "TGIs compartidos",
    samePayloadCount: "Payloads idénticos",
    differentPayloadCount: "Payloads diferentes",
    resourceClass: "Clase del resource",
    payloadA: "Payload A",
    payloadB: "Payload B",
    impact: "Impacto",
    noConflictFindings: "Ningún resultado coincide con la búsqueda y el filtro actuales.",
    conflictAnalysisTruncated: "La lista de pares de conflicto fue limitada por rendimiento.",
    resourceCfg: "Resource.cfg",
    resourceCfgWarnings: "Avisos de Resource.cfg",
    loadPriority: "Prioridad de carga",
    matchingRule: "Regla correspondiente",
    loadOrder: "Orden de carga",
    higherPriorityWins: "La prioridad más alta de Resource.cfg tiene precedencia en este par.",
    samePriorityUnknown: "Ambos packages tienen la misma prioridad en Resource.cfg. La herramienta no infiere cuál gana.",
    partialPriorityUnknown: "Solo un package coincide con Resource.cfg. Este par no causa un conflicto de recursos en el juego bajo estas reglas de carga.",
    unmatchedPriorityUnknown: "Ninguno de los packages coincide con Resource.cfg. Pueden estar en la carpeta analizada sin que el juego los cargue.",
    missingResourceCfg: "No se encontró Resource.cfg en la carpeta seleccionada ni en su carpeta superior.",
    advancedCfgUnknown: "Este Resource.cfg usa directivas avanzadas de recorrido o condición. El Manager no inferirá un ganador solo por Priority.",
    likelyHigherPriority: "Prioridad más alta",
    conflictsNext: "El análisis de conflictos por resource está implementado en modo de solo lectura.",
  },
};

const LANGUAGE_ORDER = ["en", "pt", "es"];

const PREFS_KEY = "s3cc-manager-preferences-v1";
const VALID_TABS = new Set(["manager", "dashboard", "structure", "tools", "restore"]);

function loadPreferences() {
  try {
    const parsed = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (_) {
    return {};
  }
}

const preferences = loadPreferences();
const savedLanguage =
  localStorage.getItem("s3cc-manager-language") || preferences.language || "en";


const state = {
  language: savedLanguage,
  tab: "manager",
  folder: typeof preferences.folder === "string" ? preferences.folder : "",
  items: [],
  stats: null,
  selectedId: "",
  selectedForPlan: new Set(),
  selectedForCategorization: new Set(),
  categorizationSelectionAnchorId: "",
  categorizationItems: [],
  managerSelectionAnchorId: "",
  search: typeof preferences.search === "string" ? preferences.search : "",
  status: typeof preferences.status === "string" ? preferences.status : "pending",
  isStatusFilterOpen: false,
  scanning: false,
  planning: false,
  executing: false,
  error: "",
  planError: "",
  notice: "",
  plan: null,
  organizationReview: null,
  organizationCollisionItems: [],
  restoreManifest: "",
  restorePlan: null,
  restorePreviewOpen: false,
  restoreBusy: false,
  restoreError: "",
  restoreNotice: "",
  duplicatesAnalysis: null,
  duplicatesBusy: false,
  duplicatesError: "",
  duplicatesNotice: "",
  duplicatesSearch: typeof preferences.duplicatesSearch === "string" ? preferences.duplicatesSearch : "",
  duplicatesFilter: typeof preferences.duplicatesFilter === "string" ? preferences.duplicatesFilter : "all",
  duplicateSelectedId: "",
  conflictsAnalysis: null,
  conflictsBusy: false,
  analysisRunId: 0,
  analysisPipelineBusy: false,
  analysisStatus: { manager: "not_run", duplicates: "not_run", conflicts: "not_run" },
  conflictsError: "",
  conflictsNotice: "",
  conflictsSearch: typeof preferences.conflictsSearch === "string" ? preferences.conflictsSearch : "",
  conflictsFilter:
    typeof preferences.conflictsFilter === "string" &&
    preferences.conflictsFilter !== "intentional_override" &&
    preferences.conflictsFilter !== "ignored_session"
      ? preferences.conflictsFilter
      : "attention",
  conflictSelectedId: "",
  operations: { scan: null, duplicates: null, conflicts: null },
  technicalDetails: {},
  technicalDetailsVersion: 0,
  technicalDetailsLoading: "",
  technicalDetailsErrors: {},
  technicalDetailsOpen: new Set(),
  packagePreviews: {},
  packagePreviewLoading: {},
  packagePreviewErrors: {},
  restoreHistory: [],
  restoreHistoryLoading: false,
  restoreHistoryError: "",
  cacheInfo: null,
  cacheBusy: false,
  cacheError: "",
  conflictMarks: {},
  persistentConflictMarks: {},
  persistentConflictRecords: [],
  reviewBusy: false,
  conflictCorrection: null,
  conflictCorrectionBusy: false,
  quarantineSelected: new Set(),
  dashboardFilter: "problems",
  dashboardSearch: "",
  dashboardSelected: new Set(),
  dashboardNotice: "",
  dashboardBusy: false,
  dashboardHealthFor: null,
  duplicateKeepChoice: {},
  quarantinePlan: null,
  quarantineBusy: false,
  quarantinePlanning: false,
  auditBusy: false,
  auditError: "",
  lastAuditReport: null,
  structureListing: null,
  structureCurrent: "",
  structureSelectedPath: "",
  structureDirectories: [],
  structureBusy: false,
  structureError: "",
  structureNotice: "",
  structureModalAction: "",
  manualOperations: [],
  toolsTab: "profiles",
  snapshots: [],
  meshAnalysis: null,
  meshSort: "weight",
  snapshotDiff: null,
  inboxFolder: "",
  inboxItems: [],
  inboxSelected: new Set(),
  inboxPlan: null,
  workspaceStore: null,
  toolsBusy: false,
  toolsError: "",
  toolsNotice: "",
  healthReport: null,
  protectedDirectories: [],
  protectedSelectionAnchorPath: "",
  protectedTreeExpanded: new Set(),
  protectedTreeDefaultsFor: "",
  editingRuleId: "",
  pendingRuleItem: null,
  technicalResults: [],
  technicalSelected: new Set(),
  packageCompare: null,
  dependenciesAnalysis: null,
  operationHistory: [],
  pendingEmptyFolder: "",
  pendingEmptyFolders: [],
  healthMessage: "",
  healthMessageError: false,
  pendingHealthFix: null,
  pendingContentPatch: null,
  pendingHistoryItem: null,
  pendingRestoreHistoryItem: null,
  pendingQuarantineItem: null,
  pendingAction: "",
};

if (!LANGUAGE_ORDER.includes(state.language)) state.language = "en";

const MANAGER_ROW_STRIDE = 66;
const ANALYSIS_ROW_STRIDE = 62;
const SEARCH_DEBOUNCE_MS = 100;

const managerSearchIndex = new WeakMap();
const managerVisibleMemo = {
  items: null, status: "", search: "",
  workspaceStore: null, language: "", technicalDetails: null,
  technicalDetailsVersion: -1, result: [],
};
const duplicateVisibleMemo = { analysis: null, filter: "", search: "", result: [] };
const conflictVisibleMemo = { analysis: null, filter: "", search: "", marksVersion: 0, result: [] };
const virtualViews = {
  manager: { items: null, start: -1, end: -1, raf: 0 },
  duplicates: { items: null, start: -1, end: -1, raf: 0 },
  conflicts: { items: null, start: -1, end: -1, raf: 0 },
  loadOrder: { items: null, start: -1, end: -1, raf: 0 },
};
let conflictMarksVersion = 0;

function debounce(callback, delay = SEARCH_DEBOUNCE_MS) {
  let timer = 0;
  return (...args) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => callback(...args), delay);
  };
}

function normalizedInstanceQuery(query) {
  const lower = String(query || "").trim().toLowerCase();
  if (!lower) return null;
  const pos = lower.lastIndexOf("0x");
  const candidate = (pos >= 0 ? lower.slice(pos + 2) : lower).trim();
  if (candidate.length < 8 || candidate.length > 16 || !/^[0-9a-f]+$/i.test(candidate)) {
    return null;
  }
  return candidate.toUpperCase().padStart(16, "0");
}

function managerSearchText(item) {
  if (!item) return "";
  const cached = managerSearchIndex.get(item);
  if (cached) return cached;
  const text = [
    item.name,
    item.relativePath,
    item.category,
    item.subCategory,
    item.gender,
    item.age,
    item.species,
    item.classificationReason,
    item.classificationConfidence,
    item.creator,
    item.modName,
    item.gameplayCategory,
    item.contentSource,
    item.scripted ? "script scripted s3sa" : "",
    ...(item.detectedFrom || []),
    ...(item.usageCategories || []),
    ...(item.resourceTypes || []),
    ...(item.instances || []),
  ]
    .filter(Boolean)
    .join("\n")
    .toLocaleLowerCase();
  managerSearchIndex.set(item, text);
  return text;
}

function itemMatchesManagerSearch(item, query) {
  const normalized = String(query || "").trim().toLocaleLowerCase();
  if (!normalized) return true;
  if (managerSearchText(item).includes(normalized)) return true;
  if (metadataSearchText(metadataForItem(item)).includes(normalized)) return true;

  const instance = normalizedInstanceQuery(normalized);
  if (!instance) return false;
  return (item.instances || []).some((value) =>
    String(value).replace(/^0x/i, "").toUpperCase().padStart(16, "0") === instance
  );
}

function virtualSpacer(height) {
  const spacer = document.createElement("div");
  spacer.className = "virtual-list-spacer";
  spacer.style.height = `${Math.max(0, height)}px`;
  spacer.setAttribute("aria-hidden", "true");
  return spacer;
}

function virtualRange(container, itemCount, stride) {
  return virtualRangeFor({
    scrollTop: container?.scrollTop || 0,
    viewportHeight: container?.clientHeight || 0,
    itemCount,
    stride,
    overscan: VIRTUAL_OVERSCAN,
  });
}

function updateActiveVirtualRow(container, dataKey, id, className) {
  if (!container) return;
  const attribute = dataKey.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
  for (const row of container.querySelectorAll(`[data-${attribute}]`)) {
    row.classList.toggle(className, row.dataset[dataKey] === id);
  }
}

const el = {
  tabs: [...document.querySelectorAll(".tabs button")],
  pages: [...document.querySelectorAll(".tool-page")],
  languageButton: document.querySelector("#lang-toggle-btn"),
  languageCode: document.querySelector("#lang-current-code"),
  languageMenu: document.querySelector("#lang-menu"),
  languageMenuItems: [...document.querySelectorAll("#lang-menu .lang-menu-item")],
  chooseFolderBtn: document.querySelector("#choose-folder-btn"),
  scanBtn: document.querySelector("#scan-btn"),
  clearListBtn: document.querySelector("#clear-list-btn"),
  planBtn: document.querySelector("#plan-btn"),
  selectionSummary: document.querySelector("#selection-summary"),
  folderPath: document.querySelector("#folder-path"),
  scanState: document.querySelector("#scan-state"),
  emptyState: document.querySelector("#empty-state"),
  resultsState: document.querySelector("#results-state"),
  packageList: document.querySelector("#package-list"),
  previewCard: document.querySelector("#preview-card"),
  searchInput: document.querySelector("#search-input"),
  statusFilter: document.querySelector("#status-filter"),
  statusFilterLabel: document.querySelector("#status-filter-label"),
  statusFilterDropdown: document.querySelector("#status-filter-dropdown"),
  statusFilterToggleBtn: document.querySelector("#status-filter-toggle-btn"),
  statusFilterCurrent: document.querySelector("#status-filter-current"),
  statusFilterToggleIcon: document.querySelector("#status-filter-toggle-icon"),
  statusFilterMenu: document.querySelector("#status-filter-menu"),
  organizeSelectVisible: document.querySelector("#organize-select-visible"),
  selectNoneBtn: document.querySelector("#select-none-btn"),
  categorizationQueueBtn: document.querySelector("#categorization-queue-btn"),
  categorizeSelectedBtn: document.querySelector("#categorize-selected-btn"),
  clearManualCategorizationBtn: document.querySelector("#clear-manual-categorization-btn"),
  categorizationModal: document.querySelector("#categorization-modal"),
  categorizationSelectedSummary: document.querySelector("#categorization-selected-summary"),
  categorizationSuggestionsWrap: document.querySelector("#categorization-suggestions-wrap"),
  categorizationSuggestions: document.querySelector("#categorization-suggestions"),
  categorizationDestination: document.querySelector("#categorization-destination"),
  categorizationDestinationExisting: document.querySelector("#categorization-destination-existing"),
  categorizationDestinationNew: document.querySelector("#categorization-destination-new"),
  categorizationChoicesTitle: document.querySelector("#categorization-choices-title"),
  categorizationCreateHint: document.querySelector("#categorization-create-hint"),
  categorizationDestinationList: document.querySelector("#categorization-destination-list"),
  categorizationFinalDestination: document.querySelector("#categorization-final-destination"),
  categorizationError: document.querySelector("#categorization-error"),
  categorizationCancelBtn: document.querySelector("#categorization-cancel-btn"),
  categorizationApplyBtn: document.querySelector("#categorization-apply-btn"),
  categorizationConfirmBtn: document.querySelector("#categorization-confirm-btn"),
  categorizationConfirmSummary: document.querySelector("#categorization-confirm-summary"),
  categorizationClearBtn: document.querySelector("#categorization-clear-btn"),
  planModal: document.querySelector("#plan-modal"),
  planCloseFooterBtn: document.querySelector("#plan-close-footer-btn"),
  planReviewCleanupBtn: document.querySelector("#plan-review-cleanup-btn"),
  planExecuteBtn: document.querySelector("#plan-execute-btn"),
  planFooterMessage: document.querySelector("#plan-footer-message"),
  planItems: document.querySelector("#plan-items"),
  planDirectories: document.querySelector("#plan-directories"),
  planTree: document.querySelector("#plan-tree"),
  manifestPreviewText: document.querySelector("#manifest-preview-text"),
  planStatSelected: document.querySelector("#plan-stat-selected"),
  planStatReady: document.querySelector("#plan-stat-ready"),
  planStatKept: document.querySelector("#plan-stat-kept"),
  planStatSkipped: document.querySelector("#plan-stat-skipped"),
  planStatCollisions: document.querySelector("#plan-stat-collisions"),
  planStatBlocked: document.querySelector("#plan-stat-blocked"),
  planStatReview: document.querySelector("#plan-stat-review"),
  planStatFolders: document.querySelector("#plan-stat-folders"),
  organizationReviewPanel: document.querySelector("#organization-review-panel"),
  organizationReviewSummary: document.querySelector("#organization-review-summary"),
  reviewDuplicatesBtn: document.querySelector("#review-duplicates-btn"),
  reviewCollisionsBtn: document.querySelector("#review-collisions-btn"),
  collisionReviewModal: document.querySelector("#collision-review-modal"),
  collisionReviewList: document.querySelector("#collision-review-list"),
  collisionReviewCloseFooterBtn: document.querySelector("#collision-review-close-footer-btn"),
  chooseManifestBtn: document.querySelector("#choose-manifest-btn"),
  previewRestoreBtn: document.querySelector("#preview-restore-btn"),
  executeRestoreBtn: document.querySelector("#execute-restore-btn"),
  restoreManifestPath: document.querySelector("#restore-manifest-path"),
  restoreState: document.querySelector("#restore-state"),
  restorePreviewModal: document.querySelector("#restore-preview-modal"),
  restorePreviewManifestPath: document.querySelector("#restore-preview-manifest-path"),
  restorePreviewCloseFooterBtn: document.querySelector("#restore-preview-close-footer-btn"),
  restorePreviewSummary: document.querySelector("#restore-preview-summary"),
  restoreResults: document.querySelector("#restore-results"),
  restoreItems: document.querySelector("#restore-items"),
  restoreStatTracked: document.querySelector("#restore-stat-tracked"),
  restoreStatReady: document.querySelector("#restore-stat-ready"),
  restoreStatNew: document.querySelector("#restore-stat-new"),
  restoreStatCollisions: document.querySelector("#restore-stat-collisions"),
  restoreStatBlocked: document.querySelector("#restore-stat-blocked"),
  confirmModal: document.querySelector("#confirm-modal"),
  confirmTitle: document.querySelector("#confirm-title"),
  confirmMessage: document.querySelector("#confirm-message"),
  confirmCancelBtn: document.querySelector("#confirm-cancel-btn"),
  confirmActionBtn: document.querySelector("#confirm-action-btn"),
  analyzeDuplicatesBtn: document.querySelector("#analyze-duplicates-btn"),
  clearDuplicatesBtn: document.querySelector("#clear-duplicates-btn"),
  exportDuplicatesBtn: document.querySelector("#export-duplicates-btn"),
  duplicatesState: document.querySelector("#duplicates-state"),
  duplicatesSearch: document.querySelector("#duplicates-search"),
  duplicatesFilter: document.querySelector("#duplicates-filter"),
  duplicatesEmpty: document.querySelector("#duplicates-empty"),
  duplicatesResults: document.querySelector("#duplicates-results"),
  duplicatesList: document.querySelector("#duplicates-list"),
  duplicatesPreview: document.querySelector("#duplicate-details-content"),
  duplicateDetailsModal: document.querySelector("#duplicate-details-modal"),
  duplicateDetailsCloseFooterBtn: document.querySelector("#duplicate-details-close-footer-btn"),
  dupStatPackages: document.querySelector("#dup-stat-packages"),
  dupStatExact: document.querySelector("#dup-stat-exact"),
  dupStatContent: document.querySelector("#dup-stat-content"),
  dupStatRetexture: document.querySelector("#dup-stat-retexture"),
  dupStatRelated: document.querySelector("#dup-stat-related"),
  analyzeConflictsBtn: document.querySelector("#analyze-conflicts-btn"),
  clearConflictsBtn: document.querySelector("#clear-conflicts-btn"),
  exportConflictsBtn: document.querySelector("#export-conflicts-btn"),
  conflictsState: document.querySelector("#conflicts-state"),
  conflictsSearch: document.querySelector("#conflicts-search"),
  conflictsFilter: document.querySelector("#conflicts-filter"),
  conflictsEmpty: document.querySelector("#conflicts-empty"),
  conflictsResults: document.querySelector("#conflicts-results"),
  conflictsList: document.querySelector("#conflicts-list"),
  conflictsPreview: document.querySelector("#conflicts-preview"),
  conflictDetailsModal: document.querySelector("#conflict-details-modal"),
  conflictDetailsCloseFooterBtn: document.querySelector("#conflict-details-close-footer-btn"),
  confStatPairs: document.querySelector("#conf-stat-pairs"),
  confStatReal: document.querySelector("#conf-stat-real"),
  confStatScript: document.querySelector("#conf-stat-script"),
  confStatPotential: document.querySelector("#conf-stat-potential"),
  confStatShared: document.querySelector("#conf-stat-shared"),
  scanProgress: document.querySelector("#scan-progress"),
  scanProgressTrack: document.querySelector("#scan-progress-track"),
  scanProgressBar: document.querySelector("#scan-progress-bar"),
  scanProgressText: document.querySelector("#scan-progress-text"),
  scanProgressPercent: document.querySelector("#scan-progress-percent"),
  scanProgressCount: document.querySelector("#scan-progress-count"),
  scanCancelBtn: document.querySelector("#scan-cancel-btn"),
  duplicatesProgress: document.querySelector("#duplicates-progress"),
  duplicatesProgressTrack: document.querySelector("#duplicates-progress-track"),
  duplicatesProgressBar: document.querySelector("#duplicates-progress-bar"),
  duplicatesProgressText: document.querySelector("#duplicates-progress-text"),
  duplicatesProgressPercent: document.querySelector("#duplicates-progress-percent"),
  duplicatesProgressCount: document.querySelector("#duplicates-progress-count"),
  duplicatesCancelBtn: document.querySelector("#duplicates-cancel-btn"),
  conflictsProgress: document.querySelector("#conflicts-progress"),
  conflictsProgressTrack: document.querySelector("#conflicts-progress-track"),
  conflictsProgressBar: document.querySelector("#conflicts-progress-bar"),
  conflictsProgressText: document.querySelector("#conflicts-progress-text"),
  conflictsProgressPercent: document.querySelector("#conflicts-progress-percent"),
  conflictsProgressCount: document.querySelector("#conflicts-progress-count"),
  conflictsCancelBtn: document.querySelector("#conflicts-cancel-btn"),
  restoreHistoryList: document.querySelector("#restore-history-list"),
  appShell: document.querySelector(".app-shell"),
  layout: document.querySelector(".layout"),
  cacheStatusDot: document.querySelector("#cache-status-dot"),
  cacheSummary: document.querySelector("#cache-summary"),
  openCacheBtn: document.querySelector("#open-cache-btn"),
  clearCacheBtn: document.querySelector("#clear-cache-btn"),
  diagnosticsPanel: document.querySelector("#diagnostics-panel"),
  diagnosticsContent: document.querySelector("#diagnostics-content"),
  restoreRootCheck: document.querySelector("#restore-root-check"),
  restoreManifestRoot: document.querySelector("#restore-manifest-root"),
  restoreSelectedRoot: document.querySelector("#restore-selected-root"),
  restoreRootStatus: document.querySelector("#restore-root-status"),
  structureState: document.querySelector("#structure-state"),
  structureUpBtn: document.querySelector("#structure-up-btn"),
  dashboardState: document.querySelector("#dashboard-state"),
  dashboardSearch: document.querySelector("#dashboard-search"),
  dashboardFilter: document.querySelector("#dashboard-filter"),
  dashboardEmpty: document.querySelector("#dashboard-empty"),
  dashboardResults: document.querySelector("#dashboard-results"),
  dashboardList: document.querySelector("#dashboard-list"),
  dashboardLegend: document.querySelector("#dashboard-legend"),
  dashboardSelection: document.querySelector("#dashboard-selection"),
  dashboardSelectVisible: document.querySelector("#dashboard-select-visible"),
  dashboardClearBtn: document.querySelector("#dashboard-clear-btn"),
  dashboardQuarantineBtn: document.querySelector("#dashboard-quarantine-btn"),
  dashboardApplyBtn: document.querySelector("#dashboard-apply-btn"),
  dashboardExportBtn: document.querySelector("#dashboard-export-btn"),
  structureRefreshBtn: document.querySelector("#structure-refresh-btn"),
  structureCreateBtn: document.querySelector("#structure-create-btn"),
  structureMoveBtn: document.querySelector("#structure-move-btn"),
  structureRenameBtn: document.querySelector("#structure-rename-btn"),
  structureUndoBtn: document.querySelector("#structure-undo-btn"),
  structureCurrentPath: document.querySelector("#structure-current-path"),
  structureEmpty: document.querySelector("#structure-empty"),
  structureResults: document.querySelector("#structure-results"),
  structureList: document.querySelector("#structure-list"),
  structurePreview: document.querySelector("#structure-preview"),
  structureModal: document.querySelector("#structure-modal"),
  structureModalTitle: document.querySelector("#structure-modal-title"),
  structureModalMessage: document.querySelector("#structure-modal-message"),
  structureInputWrap: document.querySelector("#structure-input-wrap"),
  structureInputLabel: document.querySelector("#structure-input-label"),
  structureInput: document.querySelector("#structure-input"),
  structureTargetWrap: document.querySelector("#structure-target-wrap"),
  structureTargetSelect: document.querySelector("#structure-target-select"),
  structureModalCancelBtn: document.querySelector("#structure-modal-cancel-btn"),
  structureModalActionBtn: document.querySelector("#structure-modal-action-btn"),
  toolsState: document.querySelector("#tools-state"),
  toolsSubtabs: [...document.querySelectorAll(".tools-subtab")],
  toolsPanelHelp: document.querySelector("#tools-panel-help"),
  busyModal: document.querySelector("#busy-modal"),
  busyModalTitle: document.querySelector("#busy-modal-title"),
  busyModalMessage: document.querySelector("#busy-modal-message"),
  reviewDetailsModal: document.querySelector("#review-details-modal"),
  reviewDetailsName: document.querySelector("#review-details-name"),
  reviewDetailsIntro: document.querySelector("#review-details-intro"),
  reviewDetailsReasons: document.querySelector("#review-details-reasons"),
  reviewDetailsCancel: document.querySelector("#review-details-cancel"),
  reviewDetailsOrganize: document.querySelector("#review-details-organize"),
  toolsProtectedSearch: document.querySelector("#tools-protected-search"),
  ruleFromPackageModal: document.querySelector("#rule-from-package-modal"),
  ruleFromPackageName: document.querySelector("#rule-from-package-name"),
  ruleFromPackageDestination: document.querySelector("#rule-from-package-destination"),
  ruleFromPackageDestinationExisting: document.querySelector("#rule-from-package-destination-existing"),
  ruleFromPackageDestinationNew: document.querySelector("#rule-from-package-destination-new"),
  ruleFromPackageDestinationTree: document.querySelector("#rule-from-package-destination-tree"),
  ruleFromPackageDestinationPreview: document.querySelector("#rule-from-package-destination-preview"),
  ruleFromPackageFilters: document.querySelector("#rule-from-package-filters"),
  ruleFromPackageRuleName: document.querySelector("#rule-from-package-rulename"),
  ruleFromPackageCancel: document.querySelector("#rule-from-package-cancel"),
  ruleFromPackageCreate: document.querySelector("#rule-from-package-create"),
  toolsChooseProtected: document.querySelector("#tools-choose-protected"),
  restoreQuarantineList: document.querySelector("#restore-quarantine-list"),
  toolsPanels: [...document.querySelectorAll(".tools-panel")],
  snapshotCreate: document.querySelector("#snapshot-create"),
  snapshotRefresh: document.querySelector("#snapshot-refresh"),
  snapshotCompareRoots: document.querySelector("#snapshot-compare-roots"),
  snapshotList: document.querySelector("#snapshot-list"),
  meshAnalyze: document.querySelector("#mesh-analyze"),
  meshSort: document.querySelector("#mesh-sort"),
  meshSummary: document.querySelector("#mesh-summary"),
  meshList: document.querySelector("#mesh-list"),
  snapshotDiff: document.querySelector("#snapshot-diff"),
  inboxChoose: document.querySelector("#inbox-choose"),
  inboxAnalyze: document.querySelector("#inbox-analyze"),
  inboxPreview: document.querySelector("#inbox-preview"),
  inboxImport: document.querySelector("#inbox-import"),
  inboxSource: document.querySelector("#inbox-source"),
  inboxList: document.querySelector("#inbox-list"),
  inboxPlan: document.querySelector("#inbox-plan"),
  toolsReadOnly: document.querySelector("#tools-readonly"),
  toolsProfilePrefix: document.querySelector("#tools-profile-prefix"),
  toolsSaveProfile: document.querySelector("#tools-save-profile"),
  toolsProtectedList: document.querySelector("#tools-protected-list"),
  toolsProtectedExpandAll: document.querySelector("#tools-protected-expand-all"),
  toolsProtectedCollapseAll: document.querySelector("#tools-protected-collapse-all"),
  protectedFoldersSummary: document.querySelector("#protected-folders-summary"),
  protectedFoldersManageBtn: document.querySelector("#protected-folders-manage-btn"),
  protectedFoldersModal: document.querySelector("#protected-folders-modal"),
  protectedFoldersModalSummary: document.querySelector("#protected-folders-modal-summary"),
  protectedFoldersCloseFooterBtn: document.querySelector("#protected-folders-close-footer-btn"),
  ruleName: document.querySelector("#rule-name"),
  ruleCategory: document.querySelector("#rule-category"),
  ruleSubcategory: document.querySelector("#rule-subcategory"),
  ruleDetected: document.querySelector("#rule-detected"),
  ruleNameContains: document.querySelector("#rule-name-contains"),
  rulePathContains: document.querySelector("#rule-path-contains"),
  ruleDestination: document.querySelector("#rule-destination"),
  ruleDestinationExisting: document.querySelector("#rule-destination-existing"),
  ruleDestinationNew: document.querySelector("#rule-destination-new"),
  ruleDestinationPreview: document.querySelector("#rule-destination-preview"),
  toolsAddRule: document.querySelector("#tools-add-rule"),
  toolsCancelRuleEdit: document.querySelector("#tools-cancel-rule-edit"),
  rulePreview: document.querySelector("#rule-preview"),
  ruleDestinationTree: document.querySelector("#rule-destination-tree"),
  toolsRulesList: document.querySelector("#tools-rules-list"),
  toolsHealthRun: document.querySelector("#tools-health-run"),
  dashboardLoadingBtn: document.querySelector("#dashboard-loading-btn"),
  healthModal: document.querySelector("#health-modal"),
  healthModalCloseBtn: document.querySelector("#health-modal-close-btn"),
  toolsLoadOrderBtn: document.querySelector("#tools-load-order-btn"),
  loadOrderModal: document.querySelector("#load-order-modal"),
  loadOrderSummary: document.querySelector("#load-order-summary"),
  loadOrderSearch: document.querySelector("#load-order-search"),
  loadOrderStatusFilter: document.querySelector("#load-order-status-filter"),
  loadOrderPriorityFilter: document.querySelector("#load-order-priority-filter"),
  loadOrderList: document.querySelector("#load-order-list"),
  loadOrderCount: document.querySelector("#load-order-count"),
  loadOrderCloseFooterBtn: document.querySelector("#load-order-close-footer-btn"),
  toolsHealthSummary: document.querySelector("#tools-health-summary"),
  toolsResourcecfg: document.querySelector("#tools-resourcecfg"),
  toolsHealthFindings: document.querySelector("#tools-health-findings"),
  toolsEmptyFolders: document.querySelector("#tools-empty-folders"),
  toolsEmptyFoldersCount: document.querySelector("#tools-empty-folders-count"),
  toolsEmptyFoldersProtected: document.querySelector("#tools-empty-folders-protected"),
  removeAllEmptyFoldersBtn: document.querySelector("#remove-all-empty-folders-btn"),
  healthModalMessage: document.querySelector("#health-modal-message"),
  toolsTechQuery: document.querySelector("#tools-tech-query"),
  toolsTechSearch: document.querySelector("#tools-tech-search"),
  toolsExportTxt: document.querySelector("#tools-export-txt"),
  toolsExportCsv: document.querySelector("#tools-export-csv"),
  toolsExportJson: document.querySelector("#tools-export-json"),
  toolsTechResults: document.querySelector("#tools-tech-results"),
  toolsCompareLeft: document.querySelector("#tools-compare-left"),
  toolsCompareRight: document.querySelector("#tools-compare-right"),
  toolsComparePackages: document.querySelector("#tools-compare-packages"),
  toolsPackageCompare: document.querySelector("#tools-package-compare"),
  toolsDependencies: document.querySelector("#tools-dependencies"),
  toolsDependencyResults: document.querySelector("#tools-dependency-results"),
};

function persistPreferences() {
  const data = {
    language: state.language,
    tab: state.tab,
    folder: state.folder,
    search: state.search,
    status: state.status,
    duplicatesSearch: state.duplicatesSearch,
    duplicatesFilter: state.duplicatesFilter,
    conflictsSearch: state.conflictsSearch,
    conflictsFilter:
      state.conflictsFilter === "intentional_override" ||
      state.conflictsFilter === "ignored_session"
        ? "all"
        : state.conflictsFilter,
  };
  localStorage.setItem(PREFS_KEY, JSON.stringify(data));
}


function formatMs(value) {
  const ms = Number(value || 0);
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(ms < 10000 ? 2 : 1)} s`;
}

async function revealSafe(path) {
  if (!path) return;
  try {
    await invoke("reveal_path", { path });
  } catch (error) {
    state.notice = `${t("navigationFailed")}: ${String(error)}`;
    render();
  }
}

async function openDirectorySafe(path) {
  if (!path) return;
  try {
    await invoke("open_directory", { path });
  } catch (error) {
    state.notice = `${t("navigationFailed")}: ${String(error)}`;
    render();
  }
}

async function refreshCacheInfo() {
  if (!state.folder) {
    state.cacheInfo = null;
    state.cacheError = "";
    renderCachePanel();
    return;
  }
  state.cacheBusy = true;
  state.cacheError = "";
  renderCachePanel();
  try {
    state.cacheInfo = await invoke("get_cache_info", { folder: state.folder });
  } catch (error) {
    state.cacheInfo = null;
    state.cacheError = String(error);
  } finally {
    state.cacheBusy = false;
    renderCachePanel();
    renderDiagnostics();
  }
}

async function clearAnalysisCache() {
  if (
    !state.folder ||
    state.cacheBusy ||
    analysisReadsBusy() ||
    state.structureBusy ||
    state.technicalDetailsLoading
  ) return;
  state.cacheBusy = true;
  renderCachePanel();
  try {
    await invoke("clear_cache", { folder: state.folder });
    state.technicalDetails = {};
    state.technicalDetailsOpen.clear();
    state.cacheError = "";
    await refreshCacheInfo();
  } catch (error) {
    state.cacheError = String(error);
  } finally {
    state.cacheBusy = false;
    renderCachePanel();
  }
}

function sameRenderKey(a, b) {
  return !!a && !!b && a.length === b.length &&
    a.every((value, index) => value === b[index]);
}

let cachePanelRenderKey = null;
function renderCachePanel() {
  if (!el.cacheSummary) return;
  const key = [state.cacheInfo, state.cacheBusy, state.cacheError, state.language,
    state.scanning, state.duplicatesBusy, state.conflictsBusy,
    state.structureBusy, state.technicalDetailsLoading];
  if (sameRenderKey(cachePanelRenderKey, key)) return;
  cachePanelRenderKey = key;
  el.cacheStatusDot.className =
    "utility-dot " + (state.cacheBusy ? "busy" : state.cacheError ? "error" : state.cacheInfo?.entries ? "ready" : "");
  if (state.cacheBusy) {
    el.cacheSummary.textContent = t("technicalDetailsLoading");
  } else if (state.cacheError) {
    el.cacheSummary.textContent = state.cacheError;
  } else if (state.cacheInfo) {
    const entries = Number(state.cacheInfo.entries) || 0;
    el.cacheSummary.textContent = t("cacheSummary")
      .replace("{count}", entries.toLocaleString(state.language))
      .replace("{size}", bytesLabel(Number(state.cacheInfo.bytes) || 0));
    el.cacheSummary.title = String(state.cacheInfo.path || "");
  } else {
    el.cacheSummary.textContent = t("cacheNoData");
  }
  const hasCache = !!state.cacheInfo?.bytes;
  el.openCacheBtn.classList.toggle("hidden", !hasCache);
  el.clearCacheBtn.classList.toggle("hidden", !hasCache);
  el.openCacheBtn.disabled = state.cacheBusy;
  el.clearCacheBtn.disabled =
    state.cacheBusy ||
    state.scanning ||
    state.duplicatesBusy ||
    state.conflictsBusy ||
    state.structureBusy ||
    !!state.technicalDetailsLoading;
}

function appendDiagnostic(label, value) {
  const row = document.createElement("div");
  row.className = "diagnostic-row";
  const span = document.createElement("span");
  span.textContent = label;
  const strong = document.createElement("strong");
  strong.textContent = value;
  row.append(span, strong);
  el.diagnosticsContent.appendChild(row);
}

let diagnosticsRenderKey = null;
function renderDiagnostics() {
  if (!el.diagnosticsContent) return;
  const key = [state.stats, state.duplicatesAnalysis, state.conflictsAnalysis, state.language];
  if (sameRenderKey(diagnosticsRenderKey, key)) return;
  diagnosticsRenderKey = key;

  const hasScanDiagnostics = !!state.stats;
  el.diagnosticsPanel?.classList.toggle("hidden", !hasScanDiagnostics);
  if (!hasScanDiagnostics) {
    if (el.diagnosticsPanel) el.diagnosticsPanel.open = false;
    el.diagnosticsContent.innerHTML = "";
    return;
  }

  el.diagnosticsContent.innerHTML = "";
  if (state.stats?.totalMs != null) {
    appendDiagnostic(t("scanTime"), formatMs(state.stats.totalMs));
  }
  const dup = state.duplicatesAnalysis?.stats;
  if (dup) {
    appendDiagnostic(`${t("duplicates")} · ${t("totalTime")}`, formatMs(dup.totalMs));
    appendDiagnostic(t("hashingTime"), formatMs(dup.hashingMs));
    appendDiagnostic(t("dbpfReadTime"), formatMs(dup.dbpfLoadMs));
    appendDiagnostic(t("resourceDecodeTime"), formatMs(dup.resourceDecodeMs));
    appendDiagnostic(t("comparisonTime"), formatMs(dup.comparisonMs));
  }
  const conf = state.conflictsAnalysis?.stats;
  if (conf) {
    const elapsed = state.operations.conflicts?.elapsedMs || 0;
    appendDiagnostic(`${t("conflicts")} · ${t("totalTime")}`, formatMs(conf.totalMs || elapsed));
    appendDiagnostic(`${t("conflicts")} · ${t("hashingTime")}`, formatMs(conf.hashingMs));
    appendDiagnostic(`${t("conflicts")} · ${t("dbpfReadTime")}`, formatMs(conf.dbpfLoadMs));
    appendDiagnostic(`${t("conflicts")} · ${t("resourceDecodeTime")}`, formatMs(conf.resourceDecodeMs));
    appendDiagnostic(`${t("conflicts")} · ${t("comparisonTime")}`, formatMs(conf.comparisonMs));
  }
  if (state.cacheInfo) {
    appendDiagnostic(t("cacheEntries"), String(state.cacheInfo.entries ?? 0));
    appendDiagnostic(t("cacheSize"), bytesLabel(state.cacheInfo.bytes));
  }
  if (!el.diagnosticsContent.children.length) {
    appendDiagnostic(t("performanceDiagnostics"), "—");
  }
}

function applyPersistentDecisionRecords(records) {
  state.persistentConflictRecords = Array.isArray(records) ? records : [];
  state.persistentConflictMarks = {};
  for (const record of state.persistentConflictRecords) {
    if (record?.decisionKey && record?.mark === "intentional_override") {
      state.persistentConflictMarks[record.decisionKey] = "intentional";
    }
  }
  conflictMarksVersion += 1;
}

async function refreshConflictDecisions() {
  if (!state.folder) {
    applyPersistentDecisionRecords([]);
    renderConflicts();
    renderAuditPanel();
    return;
  }

  state.reviewBusy = true;
  try {
    const records = await invoke("load_conflict_decisions", { folder: state.folder });
    applyPersistentDecisionRecords(records);
  } catch (error) {
    state.conflictsNotice = String(error);
    applyPersistentDecisionRecords([]);
  } finally {
    state.reviewBusy = false;
    renderConflicts();
    renderAuditPanel();
    renderStructure();
  }
}

function effectiveConflictMark(finding) {
  if (!finding) return null;
  if (state.conflictMarks[finding.id] === "ignored") return "ignored";
  if (state.persistentConflictMarks[finding.decisionKey] === "intentional") return "intentional";
  return null;
}

async function setConflictMark(finding, mark) {
  if (!finding || state.reviewBusy) return;

  if (mark === "ignored") {
    state.conflictMarks[finding.id] = "ignored";
    conflictMarksVersion += 1;
    renderConflicts();
    return;
  }

  if (mark === null && state.conflictMarks[finding.id] === "ignored") {
    delete state.conflictMarks[finding.id];
    conflictMarksVersion += 1;
    renderConflicts();
    return;
  }

  state.reviewBusy = true;
  renderConflicts();

  try {
    const records = await invoke("set_conflict_decision", {
      folder: state.folder,
      decisionKey: finding.decisionKey,
      mark: mark === "intentional" ? "intentional_override" : null,
      leftSha256: finding.left?.fileSha256 || "",
      rightSha256: finding.right?.fileSha256 || "",
      leftRelativePath: finding.left?.relativePath || "",
      rightRelativePath: finding.right?.relativePath || "",
    });
    applyPersistentDecisionRecords(records);
    delete state.conflictMarks[finding.id];
    conflictMarksVersion += 1;
  } catch (error) {
    state.conflictsNotice = String(error);
  } finally {
    state.reviewBusy = false;
    renderConflicts();
    renderAuditPanel();
    renderStructure();
  }
}

function reportCell(value) {
  return String(value ?? "")
    .replaceAll("|", "\\|")
    .replaceAll("\n", " ");
}

function analysisReadsBusy() {
  return state.scanning || state.analysisPipelineBusy ||
    state.duplicatesBusy || state.conflictsBusy;
}

function analysisSessionMatches(folder, runId) {
  return state.folder === folder && state.analysisRunId === runId;
}

function analysisReportStatus(kind) {
  return {
    status: state.analysisStatus[kind],
    error: kind === "manager" ? state.error :
      kind === "duplicates" ? state.duplicatesError : state.conflictsError,
  };
}

function buildAuditSnapshot() {
  const conflicts = state.conflictsAnalysis
    ? {
        ...state.conflictsAnalysis,
        findings: (state.conflictsAnalysis.findings || []).map((finding) => ({
          ...finding,
          reviewDecision: effectiveConflictMark(finding),
          persistentDecision:
            state.persistentConflictMarks[finding.decisionKey] === "intentional"
              ? "intentional_override"
              : null,
        })),
      }
    : null;

  return {
    schemaVersion: 5,
    analysisStatus: {
      manager: analysisReportStatus("manager"),
      duplicates: analysisReportStatus("duplicates"),
      conflicts: analysisReportStatus("conflicts"),
    },
    generatedAt: new Date().toISOString(),
    root: state.folder,
    language: state.language,
    manager: state.stats
      ? {
          stats: state.stats,
          packages: state.items.map((item) => ({
            name: item.name,
            path: item.path,
            relativePath: item.relativePath,
            status: item.status,
            classificationConfidence: item.classificationConfidence,
            creator: item.creator,
            modName: item.modName,
            gameplayCategory: item.gameplayCategory,
            category: item.category,
            subCategory: item.subCategory,
            destinationPath: item.destinationPath,
            classificationReason: item.classificationReason,
            warnings: item.warnings || [],
          })),
        }
      : null,
    duplicates: state.duplicatesAnalysis,
    conflicts,
    persistentConflictDecisions: state.persistentConflictRecords,
    manualOperations: state.manualOperations,
    restorePreview: state.restorePlan,
    quarantinePreview: state.quarantinePlan,
    cache: state.cacheInfo,
    workspace: state.workspaceStore,
    health: state.healthReport,
    dependencies: state.dependenciesAnalysis,
    operationHistory: state.operationHistory,
    performance: {
      scan: state.stats?.totalMs ?? null,
      duplicates: state.duplicatesAnalysis?.stats ?? null,
      conflicts: state.conflictsAnalysis?.stats ?? null,
    },
  };
}

function buildAuditMarkdown(snapshot) {
  const lines = [
    "# S3CC Manager Audit Report",
    "",
    `- ${t("reportGeneratedAt")}: ${snapshot.generatedAt}`,
    `- Root: ${snapshot.root || "—"}`,
    `- ${t("language")}: ${snapshot.language}`,
    "",
    "## Manager",
    "",
  ];

  lines.push(`- ${t("analysisStatusLabel")}: ${t("analysisStatus_" + snapshot.analysisStatus.manager.status)}`, "");
  if (snapshot.analysisStatus.manager.error) {
    lines.push(`- ${t("analysisErrorLabel")}: ${snapshot.analysisStatus.manager.error}`, "");
  }
  if (!snapshot.manager) {
    lines.push(t("reportNotAnalyzed"), "");
  } else {
    const stats = snapshot.manager.stats || {};
    lines.push(
      `Packages: ${stats.packages ?? snapshot.manager.packages.length} · ${t("classified")}: ${stats.classified ?? 0} · ${t("mixed")}: ${stats.mixed ?? 0} · ${t("needsReview")}: ${stats.needsReview ?? 0} · ${t("invalid")}: ${stats.invalid ?? 0}`,
      "",
      "| Package | Status | Confidence | Creator / Mod | Category | Destination | Evidence |",
      "| --- | --- | --- | --- | --- | --- | --- |"
    );
    for (const item of snapshot.manager.packages) {
      lines.push(
        `| ${reportCell(item.relativePath || item.name)} | ${reportCell(item.status)} | ${reportCell(item.classificationConfidence)} | ${reportCell([item.creator, item.modName].filter(Boolean).join(" / "))} | ${reportCell([item.gameplayCategory, item.category, item.subCategory].filter(Boolean).join(" / "))} | ${reportCell(item.destinationPath)} | ${reportCell(item.classificationReason)} |`
      );
    }
    lines.push("");
  }

  lines.push("## Duplicates", "");
  lines.push(`- ${t("analysisStatusLabel")}: ${t("analysisStatus_" + snapshot.analysisStatus.duplicates.status)}`, "");
  if (snapshot.analysisStatus.duplicates.error) {
    lines.push(`- ${t("analysisErrorLabel")}: ${snapshot.analysisStatus.duplicates.error}`, "");
  }
  if (!snapshot.duplicates) {
    lines.push(t("reportNotAnalyzed"), "");
  } else {
    const ds = snapshot.duplicates.stats || {};
    lines.push(
      `Packages: ${ds.packagesScanned ?? 0} · Exact groups: ${ds.exactGroups ?? 0} · Content groups: ${ds.contentGroups ?? 0} · Retextures: ${ds.retextureRelations ?? 0} · Related: ${ds.relatedVariantRelations ?? 0}`,
      ""
    );
    for (const group of snapshot.duplicates.groups || []) {
      lines.push(
        `### ${duplicateKindLabel(group.kind)}`,
        "",
        ...((group.members || []).map((member) => `- ${member.relativePath} — ${member.fileSha256 || ""}`)),
        ""
      );
    }
    for (const relation of snapshot.duplicates.relations || []) {
      lines.push(
        `### ${duplicateKindLabel(relation.kind)}`,
        "",
        `- A: ${relation.left?.relativePath || "—"}`,
        `- B: ${relation.right?.relativePath || "—"}`,
        `- Shared resources: ${relation.sharedResourceCount ?? 0}`,
        ""
      );
    }
  }

  lines.push("## Conflicts", "");
  lines.push(`- ${t("analysisStatusLabel")}: ${t("analysisStatus_" + snapshot.analysisStatus.conflicts.status)}`, "");
  if (snapshot.analysisStatus.conflicts.error) {
    lines.push(`- ${t("analysisErrorLabel")}: ${snapshot.analysisStatus.conflicts.error}`, "");
  }
  if (!snapshot.conflicts) {
    lines.push(t("reportNotAnalyzed"), "");
  } else {
    const cs = snapshot.conflicts.stats || {};
    lines.push(
      `Pairs: ${cs.packagePairs ?? 0} · Visual: ${cs.visualOverrides ?? 0} · Catalog: ${cs.catalogOverrides ?? 0} · Gameplay: ${cs.gameplayOverrides ?? 0} · Script: ${cs.scriptConflicts ?? 0}`,
      ""
    );
    for (const finding of snapshot.conflicts.findings || []) {
      lines.push(
        `### ${finding.reviewDecision === "intentional" ? t("savedIntentionalOverride") : conflictKindLabel(finding.kind)}`,
        "",
        `- A: ${finding.left?.relativePath || "—"}`,
        `- B: ${finding.right?.relativePath || "—"}`,
        `- Decision key: ${finding.decisionKey || "—"}`,
        `- ${t("reportDecision")}: ${finding.reviewDecision || "—"}`,
        `- Shared TGIs: ${finding.sharedResourceCount ?? 0}`,
        `- Different payloads: ${finding.differentPayloadCount ?? 0}`,
        `- Load order: ${finding.loadOrderStatus || "—"}`,
        ""
      );
    }
  }

  lines.push("## Saved Conflict Decisions", "");
  if (!snapshot.persistentConflictDecisions?.length) {
    lines.push("—", "");
  } else {
    for (const decision of snapshot.persistentConflictDecisions) {
      lines.push(
        `- ${decision.mark}: ${decision.leftRelativePath} ↔ ${decision.rightRelativePath} (${decision.decisionKey})`
      );
    }
    lines.push("");
  }

  lines.push(`## ${t("manualOperations")}`, "");
  if (!snapshot.manualOperations?.length) {
    lines.push("—", "");
  } else {
    for (const operation of snapshot.manualOperations) {
      const source = operation.sourceRelativePath || "—";
      const destination = operation.destinationRelativePath || "—";
      lines.push(
        `- ${operation.createdAt} · ${operation.operation} · ${source} → ${destination}`
      );
    }
    lines.push("");
  }

  lines.push("## Workspace", "");
  if (snapshot.workspace) {
    lines.push(
      `- Read-only: ${snapshot.workspace.readOnly}`,
      `- Active profile: ${snapshot.workspace.activeProfileId}`,
      `- Profiles: ${snapshot.workspace.profiles?.length || 0}`,
      `- Tagged packages: ${Object.keys(snapshot.workspace.packageMetadata || {}).length}`,
      ""
    );
  } else lines.push("—", "");

  lines.push("## Mods Health", "");
  if (snapshot.health) {
    const hs = snapshot.health.stats || {};
    lines.push(
      `- Packages: ${hs.packages ?? 0}`,
      `- Unreadable: ${hs.unreadable ?? 0}`,
      `- Empty folders: ${hs.emptyFolders ?? 0}`,
      `- Resource.cfg uncovered: ${hs.resourceCfgUncovered ?? 0}`,
      `- Outside root: ${hs.packagesOutsideRoot ?? 0}`,
      ""
    );
  } else lines.push(t("reportNotAnalyzed"), "");

  lines.push("## Snapshots / Dependencies", "");
  lines.push(
    `- Snapshots: ${snapshot.snapshots?.length || 0}`,
    `- Potential dependencies: ${snapshot.dependencies?.findings?.length || 0}`,
    `- History entries: ${snapshot.operationHistory?.length || 0}`,
    ""
  );

  lines.push("## Performance", "");
  if (snapshot.performance.scan != null) {
    lines.push(`- Scan: ${formatMs(snapshot.performance.scan)}`);
  }
  if (snapshot.performance.duplicates?.totalMs != null) {
    lines.push(`- Duplicates: ${formatMs(snapshot.performance.duplicates.totalMs)}`);
  }
  if (snapshot.performance.conflicts?.totalMs != null) {
    lines.push(`- Conflicts: ${formatMs(snapshot.performance.conflicts.totalMs)}`);
  }
  lines.push("");

  return lines.join("\n");
}

async function exportAuditReport() {
  if (!state.folder || state.auditBusy || state.reviewBusy ||
      state.structureBusy || analysisReadsBusy()) return;
  state.auditBusy = true;
  state.auditError = "";
  renderAuditPanel();
  renderStructure();

  try {
    await refreshManualOperations();
    const snapshot = buildAuditSnapshot();
    const result = await invoke("save_audit_report", {
      folder: state.folder,
      markdown: buildAuditMarkdown(snapshot),
      jsonContent: JSON.stringify(snapshot, null, 2),
    });
    state.lastAuditReport = result;
    if (result?.directory) openDirectorySafe(result.directory);
  } catch (error) {
    state.auditError = String(error);
  } finally {
    state.auditBusy = false;
    renderAuditPanel();
    renderStructure();
  }
}

// The report is exported from Cleanup; its status appears in Cleanup's state line.
function renderAuditPanel() {
  if (state.auditBusy) state.dashboardNotice = t("exportingAuditReport");
  else if (state.auditError) state.dashboardNotice = `${t("auditReportFailed")}: ${state.auditError}`;
  else if (state.lastAuditReport) state.dashboardNotice = `${t("auditReportSaved")}: ${state.lastAuditReport.markdownPath}`;
  if (state.tab === "dashboard") renderDashboard();
}

function t(key) {
  return I18N[state.language]?.[key] ?? I18N.en[key] ?? key;
}

// Mods scans can inspect Overrides and other sources, but only files inside
// Packages are eligible for automatic organization.
// A Mods root is recognized by its name or by scanned files under Packages\,
// so copies such as "Mods - Copy" are handled too.
let modsRootCache = { items: null, folder: null, value: false };
function scanRootIsModsRoot() {
  if (modsRootCache.items === state.items && modsRootCache.folder === state.folder) {
    return modsRootCache.value;
  }
  const value = /[\\/]Mods[\\/]*$/i.test(state.folder || "") ||
    (state.items || []).some((entry) => /^Packages[\\/]/i.test(String(entry.relativePath || "")));
  modsRootCache = { items: state.items, folder: state.folder, value };
  return value;
}

function isOutsidePackages(item) {
  return scanRootIsModsRoot() &&
    !/^Packages[\\/]/i.test(String(item?.relativePath || ""));
}

// Same matching as the planner (workspace.rs): protected folders and custom rules.
function normalizeRelativeText(value) {
  return String(value || "").replace(/\//g, "\\").replace(/^\\+|\\+$/g, "").toLowerCase();
}

function protectedFolderFor(item) {
  const relative = normalizeRelativeText(item?.relativePath);
  return (activeWorkspaceProfile()?.protectedFolders || []).find((folder) => {
    const name = normalizeRelativeText(folder);
    return name && (relative === name || relative.startsWith(`${name}\\`) || relative.includes(`\\${name}\\`));
  }) || null;
}

function ruleMatches(rule, item) {
  if (!rule || rule.enabled === false || !String(rule.destination || "").trim()) return false;
  const same = (a, b) => String(a || "").toLowerCase() === String(b || "").toLowerCase();
  if (rule.category && !same(item.category, rule.category)) return false;
  if (rule.subCategory && !same(item.subCategory, rule.subCategory)) return false;
  if (rule.detectedFrom && !(item.detectedFrom || []).some((value) => same(value, rule.detectedFrom))) return false;
  if (rule.nameContains && !String(item.name || "").toLowerCase().includes(rule.nameContains.toLowerCase())) return false;
  if (rule.pathContains && !String(item.relativePath || "").toLowerCase().includes(rule.pathContains.toLowerCase())) return false;
  return true;
}

function customRuleFor(item) {
  if (!item || item.status === "invalid") return null;
  return (activeWorkspaceProfile()?.rules || []).find((rule) => ruleMatches(rule, item)) || null;
}

// EA Store content patch: never normal CC, never a conflict. Health
// surfaces it with a dedicated move to the ContentPatch folder.
function isContentPatchPackage(item) {
  const name = String(item?.name || item?.path || "").split(/[\\/]/).pop() || "";
  return name.toLowerCase() === "contentpatch.package";
}

function eligibleForPlan(item) {
  if (!item?.path || item.alreadyOrganized || item.status === "invalid") return false;
  if (isContentPatchPackage(item)) return false;
  if (isOutsidePackages(item) || protectedFolderFor(item)) return false;
  if (customRuleFor(item)) return true;
  if (item.status !== "classified" || !item.destinationPath) return false;
  return item.classificationConfidence === "high" || item.classificationConfidence === "manual";
}

// Specific explanation for the same gates as eligibleForPlan(), in the
// same order. A custom rule only bypasses the classification gates below
// it, never already-organized/invalid/outside/protected.
function ineligibleReason(item) {
  if (isContentPatchPackage(item)) return t("notEligibleContentPatch");
  if (!item?.path || item.status === "invalid") return t("notEligibleInvalid");
  if (item.alreadyOrganized) return t("alreadyOrganized");
  if (isOutsidePackages(item)) return t("notEligibleOutside");
  const protectedFolder = protectedFolderFor(item);
  if (protectedFolder) return t("protectedPackage").replace("{folder}", protectedFolder);
  if (customRuleFor(item)) return null;
  if (item.status === "mixed") return t("notEligibleMixed");
  if (item.status === "needs_review") return t("notEligibleNeedsReview");
  if (item.status !== "classified") return t("notEligibleUnknown");
  if (!item.destinationPath) return t("notEligibleNoDestination");
  if (item.classificationConfidence !== "high" && item.classificationConfidence !== "manual") {
    return t("notEligibleConfidence");
  }
  return null;
}

function needsCategorization(item) {
  if (!item?.path || item.alreadyOrganized || item.status === "invalid") return false;
  if (isContentPatchPackage(item)) return false;
  if (isOutsidePackages(item) || protectedFolderFor(item) || customRuleFor(item)) return false;
  if (eligibleForPlan(item)) return false;
  return ["mixed", "needs_review", "unknown"].includes(item.status)
    || item.status !== "classified"
    || !item.destinationPath
    || !["high", "manual"].includes(item.classificationConfidence);
}

function manualOrganizationView() {
  return ["pending", "needs_categorization", "mixed", "needs_review", "unknown", "classified"]
    .includes(state.status);
}

// Views whose packages cannot be categorized automatically: the manual
// action takes Preview Plan's primary footer position there.
function manualPrimaryView() {
  return ["needs_categorization", "mixed", "needs_review", "unknown"]
    .includes(state.status);
}

function categorizationQueueItems() {
  return (state.items || []).filter(needsCategorization);
}

function normalizeManualDestination(value) {
  const raw = String(value || "").trim();
  if (!raw || raw.startsWith("\\") || raw.startsWith("/")
      || /^[A-Za-z]:/.test(raw)) return null;
  const parts = raw.replaceAll("/", "\\").split("\\").map((part) => part.trim());
  const invalid = parts.some((part) =>
    !part || part === "." || part === ".." || part.endsWith(" ") || part.endsWith(".")
    || /[<>:\"/|?*\u0000-\u001f]/.test(part)
    || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(part));
  if (invalid) return null;
  if (parts[0]?.toLowerCase() === "packages") parts.shift();
  if (parts[0]?.toLowerCase() === "cas") parts.shift();
  return parts.length ? parts.join("\\") : null;
}

function destinationWithoutPackages(value) {
  return normalizeManualDestination(value) || "";
}

function stripDestinationPrefix(destination) {
  const prefix = String(activeWorkspaceProfile()?.destinationPrefix || "")
    .replaceAll("/", "\\").split("\\").map((part) => part.trim()).filter(Boolean);
  if (prefix[0]?.toLowerCase() === "packages") prefix.shift();
  if (prefix[0]?.toLowerCase() === "cas") prefix.shift();
  const parts = String(destination || "").split("\\").filter(Boolean);
  if (prefix.length && parts.length > prefix.length
      && prefix.every((part, index) => part.toLowerCase() === parts[index].toLowerCase())) {
    return parts.slice(prefix.length).join("\\");
  }
  return destination;
}

function manualDestinationPreview(value) {
  const destination = normalizeManualDestination(value);
  if (!destination) return "";
  const prefix = String(activeWorkspaceProfile()?.destinationPrefix || "")
    .replaceAll("/", "\\").split("\\").map((part) => part.trim()).filter(Boolean);
  if (prefix[0]?.toLowerCase() === "packages") prefix.shift();
  if (prefix[0]?.toLowerCase() === "cas") prefix.shift();
  return ["Packages", ...prefix, destination].join("\\");
}

function existingManualItems(items = state.items || []) {
  return items.filter((item) =>
    item.classificationConfidence === "manual"
    || (item.detectedFrom || []).includes("ManualReview")
    || manualClassificationForItem(item));
}

function renderCategorizationBar() {
  if (!el.categorizationQueueBtn) return;
  const queue = categorizationQueueItems();
  const selected = queue.filter((item) => state.selectedForCategorization.has(item.id));
  const blocked = Math.max(0, (state.items || []).length - queue.length
    - (state.items || []).filter((item) => eligibleForPlan(item)).length);
  el.categorizationQueueBtn.title = [
    t("needsCategorizationSummary").replace("{count}", String(queue.length)),
    blocked ? t("categorizationBlockedSummary").replace("{count}", String(blocked)) : "",
    workspaceReadOnly() ? t("categorizationReadOnly") : "",
  ].filter(Boolean).join(" ");
  el.categorizationQueueBtn.textContent =
    `${t("needsCategorization")} (${queue.length})`;
  el.categorizationQueueBtn.disabled = !queue.length;
  el.categorizationQueueBtn.classList.toggle("active", state.status === "needs_categorization");
  el.categorizationQueueBtn.classList.toggle(
    "hidden", !queue.length || state.status === "needs_categorization");
  const manualPrimary = manualPrimaryView();
  el.planBtn?.classList.toggle("hidden", manualPrimary);
  el.categorizeSelectedBtn.textContent =
    t("categorizeSelected").replace("{count}", String(selected.length));
  el.categorizeSelectedBtn.classList.toggle(
    "hidden", !manualPrimary && !selected.length);
  el.categorizeSelectedBtn.classList.toggle("primary-btn", manualPrimary);
  el.categorizeSelectedBtn.classList.toggle("secondary-btn", !manualPrimary);
  el.categorizeSelectedBtn.disabled =
    !selected.length || workspaceReadOnly() || state.reviewBusy || analysisReadsBusy();
  el.categorizeSelectedBtn.title = workspaceReadOnly() ? t("categorizationReadOnly") : "";
  const manualSelected = existingManualItems(
    (state.items || []).filter((item) =>
      state.selectedForPlan.has(item.id) || state.selectedForCategorization.has(item.id))
  );
  el.clearManualCategorizationBtn.textContent =
    `${t("clearManualCategorization")} (${manualSelected.length})`;
  el.clearManualCategorizationBtn.classList.toggle("hidden", !manualSelected.length);
  el.clearManualCategorizationBtn.disabled =
    !manualSelected.length || workspaceReadOnly() || state.reviewBusy || analysisReadsBusy();
  el.clearManualCategorizationBtn.title =
    workspaceReadOnly() ? t("categorizationReadOnly") : "";
}

// Windows Explorer-style selection for checkbox lists: a plain checkbox
// click toggles one item and becomes the anchor, Shift+click applies the
// same checked state to the visible range between anchor and target, and
// Ctrl+click on a row toggles without disturbing the rest of the selection.
function applySelectionClick({ items, selected, anchorKey, targetKey, keyOf, canSelect, checked, shiftKey }) {
  const targetIndex = items.findIndex((item) => keyOf(item) === targetKey);
  if (targetIndex < 0) return anchorKey;
  const anchorIndex = shiftKey
    ? items.findIndex((item) => keyOf(item) === anchorKey)
    : -1;
  const start = anchorIndex >= 0 ? Math.min(anchorIndex, targetIndex) : targetIndex;
  const end = anchorIndex >= 0 ? Math.max(anchorIndex, targetIndex) : targetIndex;
  for (let index = start; index <= end; index += 1) {
    const item = items[index];
    if (!canSelect(item)) continue;
    if (checked) selected.add(keyOf(item));
    else selected.delete(keyOf(item));
  }
  return shiftKey && anchorIndex >= 0 ? anchorKey : targetKey;
}

function selectionCheckbox(checked, title) {
  const label = document.createElement("label");
  label.className = "selection-check";
  label.title = title;
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.checked = checked;
  label.appendChild(checkbox);
  return { label, checkbox };
}

function statusLabel(status) {
  return {
    classified: t("classified"),
    mixed: t("mixed"),
    needs_review: t("needsReview"),
    unknown: t("unknown"),
    invalid: t("invalid"),
  }[status] || status;
}

function planCanExecute(plan) {
  const stats = plan?.stats || {};
  return (stats.ready ?? 0) + (stats.review ?? 0) > 0 && (stats.blocked ?? 0) === 0 && !workspaceReadOnly();
}

function planStatusLabel(status) {
  return {
    ready: t("readyToMove"),
    keep_uncategorized: t("keptUncategorized"),
    ready_uncategorized: t("moveToNotCategorized"),
    ready_duplicate: t("duplicateToReview"),
    ready_collision: t("collisionToReview"),
    already_organized: t("alreadyOrganized"),
    duplicate_skipped: t("duplicateSkipped"),
    collision_same_content: t("collisionSame"),
    collision_different_content: t("collisionDifferent"),
    blocked: t("blocked"),
    protected: t("protectedStatus"),
    ready_review: t("goesToReview"),
    store_outside_packages: t("storeOutsidePackages"),
  }[status] || status;
}

function confidenceLabel(value) {
  return {
    high: t("confidenceHigh"),
    medium: t("confidenceMedium"),
    low: t("confidenceLow"),
    manual: t("confidenceManual"),
  }[value] || value || "—";
}

function restoreStatusLabel(status) {
  return {
    ready_restore: t("readyToRestore"),
    already_restored: t("alreadyRestored"),
    ready_new: t("readyNew"),
    already_uncategorized: t("alreadyUncategorized"),
    collision_same_content: t("collisionSame"),
    collision_different_content: t("collisionDifferent"),
    changed: t("changed"),
    missing: t("missing"),
    ambiguous: t("ambiguous"),
  }[status] || status;
}

let renderedStaticLanguage = "";
let renderedDynamicLanguageKey = null;

function renderLanguage() {
  document.documentElement.lang = state.language;
  // Static labels only change with the language; rewriting ~200 DOM nodes on
  // every render made tab switches feel heavy. Dynamic filters below still
  // refresh on every call.
  if (renderedStaticLanguage !== state.language) {
    renderedStaticLanguage = state.language;
    for (const element of document.querySelectorAll("[data-i18n]")) {
      const key = element.dataset.i18n;
      element.textContent = t(key);
    }
    for (const element of document.querySelectorAll("[data-i18n-placeholder]")) {
      element.placeholder = t(element.dataset.i18nPlaceholder);
    }
    // Empty lists show a localized hint through CSS (:empty::before).
    for (const element of document.querySelectorAll("[data-i18n-empty]")) {
      element.dataset.empty = t(element.dataset.i18nEmpty);
    }
    window.dispatchEvent(new CustomEvent("s3cc-language-changed", { detail: state.language }));
  }
  if (el.languageCode) el.languageCode.textContent = state.language.toUpperCase();
  // Like the Splitter, the active language is shown on the button only.
  el.languageMenuItems.forEach((btn) => {
    const isActive = btn.dataset.lang === state.language;
    btn.classList.toggle("hidden", isActive);
    btn.classList.toggle("active", isActive);
    btn.hidden = isActive;
    btn.setAttribute("aria-hidden", String(isActive));
    btn.setAttribute("aria-selected", String(isActive));
    btn.title = btn.dataset.lang.toUpperCase();
  });
  el.languageButton?.setAttribute(
    "aria-expanded",
    String(!el.languageMenu?.classList.contains("hidden"))
  );
  // Filter menus/counts and the selection footer do not depend on which
  // main tab is active. Rebuilding them on every tab switch scanned the
  // item list and recreated menu DOM even when nothing had changed.
  const dynamicKey = [state.language, state.items, state.status,
    state.isStatusFilterOpen, state.workspaceStore,
    state.technicalDetails, state.technicalDetailsVersion,
    state.duplicatesFilter, state.conflictsFilter, state.selectedForPlan.size,
    state.selectedForCategorization.size,
    analysisReadsBusy(), state.planning, state.executing, state.structureBusy];
  if (sameRenderKey(renderedDynamicLanguageKey, dynamicKey)) return;
  renderedDynamicLanguageKey = dynamicKey;
  if (el.searchInput) el.searchInput.placeholder = t("search");
  if (el.duplicatesSearch) el.duplicatesSearch.placeholder = t("search");
  if (el.conflictsSearch) el.conflictsSearch.placeholder = t("search");
  renderStatusFilter();
  renderDuplicateFilter();
  renderConflictFilter();
  renderSelectionSummary();
}


function renderStatusFilter() {
  if (!el.statusFilterMenu) return;

  const options = [
    ["pending", t("pendingOrganization")],
    ["needs_categorization", t("needsCategorization")],
    ["already_organized", t("alreadyOrganized")],
    ["all", t("allStatuses")],
    ["classified", t("classified")],
    ["mixed", t("mixed")],
    ["needs_review", t("needsReview")],
    ["unknown", t("unknown")],
    ["invalid", t("invalid")],
  ];

  const counts = { all: state.items.length, pending: 0, already_organized: 0, needs_categorization: 0 };
  for (const item of state.items) {
    counts[item.alreadyOrganized ? "already_organized" : "pending"] += 1;
    if (needsCategorization(item)) counts.needs_categorization += 1;
    if (item.status in counts || options.some(([value]) => value === item.status)) {
      counts[item.status] = (counts[item.status] || 0) + 1;
    }
  }

  const active = options.find(([value]) => value === state.status) || options[0];
  el.statusFilterLabel.textContent = `${t("filter")}:`;
  el.statusFilterCurrent.textContent = `${active[1]} (${counts[active[0]] ?? 0})`;
  el.statusFilterToggleBtn.setAttribute("aria-expanded", String(state.isStatusFilterOpen));
  el.statusFilterToggleIcon.className =
    `fa-solid ${state.isStatusFilterOpen ? "fa-angle-up" : "fa-angle-down"}`;
  el.statusFilterMenu.classList.toggle("hidden", !state.isStatusFilterOpen);
  el.statusFilterMenu.innerHTML = "";

  for (const [value, label] of options) {
    const button = document.createElement("button");
    const activeFilter = value === state.status;
    button.type = "button";
    button.className =
      "lang-menu-item content-filter-menu-item" + (activeFilter ? " active" : "");
    button.textContent = `${label} (${counts[value] ?? 0})`;
    button.disabled = activeFilter;
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      state.status = value;
      state.isStatusFilterOpen = false;
      persistPreferences();
      renderStatusFilter();
      renderResults();
    });
    el.statusFilterMenu.appendChild(button);
  }
}

function renderDuplicateFilter() {
  if (!el.duplicatesFilter) return;
  const options = [
    ["all", t("allDuplicateTypes")],
    ["exact_duplicate", t("exactDuplicate")],
    ["content_duplicate", t("contentDuplicate")],
    ["retexture", t("retexture")],
    ["recategorized_variant", t("recategorizedVariant")],
    ["related_variant", t("relatedVariant")],
  ];
  el.duplicatesFilter.innerHTML = "";
  for (const [value, label] of options) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    option.selected = state.duplicatesFilter === value;
    el.duplicatesFilter.appendChild(option);
  }
}

function duplicateKindLabel(kind) {
  return {
    exact_duplicate: t("exactDuplicate"),
    content_duplicate: t("contentDuplicate"),
    retexture: t("retexture"),
    recategorized_variant: t("recategorizedVariant"),
    related_variant: t("relatedVariant"),
  }[kind] || kind;
}

function duplicateExplanation(kind) {
  return {
    exact_duplicate: t("exactExplanation"),
    content_duplicate: t("contentExplanation"),
    retexture: t("retextureExplanation"),
    recategorized_variant: t("recategorizedExplanation"),
    related_variant: t("relatedExplanation"),
  }[kind] || "";
}

function flattenedDuplicateFindings() {
  const analysis = state.duplicatesAnalysis;
  if (!analysis) return [];
  return [
    ...(analysis.groups || []).map((item) => ({ ...item, findingType: "group" })),
    ...(analysis.relations || []).map((item) => ({ ...item, findingType: "relation" })),
  ];
}

function visibleDuplicateFindings() {
  const analysis = state.duplicatesAnalysis;
  const search = state.duplicatesSearch.trim().toLocaleLowerCase();
  if (
    duplicateVisibleMemo.analysis === analysis &&
    duplicateVisibleMemo.filter === state.duplicatesFilter &&
    duplicateVisibleMemo.search === search
  ) {
    return duplicateVisibleMemo.result;
  }

  const queryInstance = normalizedInstanceQuery(search);
  const result = flattenedDuplicateFindings().filter((item) => {
    if (state.duplicatesFilter !== "all" && item.kind !== state.duplicatesFilter) return false;
    if (!search) return true;

    const values = item.findingType === "group"
      ? (item.members || []).flatMap((member) => [member.name, member.relativePath, ...(member.instances || [])])
      : [
          item.left?.name,
          item.left?.relativePath,
          ...(item.left?.instances || []),
          item.right?.name,
          item.right?.relativePath,
          ...(item.right?.instances || []),
        ];

    const haystack = values.filter(Boolean).join("\n").toLocaleLowerCase();
    if (haystack.includes(search)) return true;
    if (!queryInstance) return false;
    return values.some((value) =>
      /^0x[0-9a-f]+$/i.test(String(value)) &&
      String(value).replace(/^0x/i, "").toUpperCase().padStart(16, "0") === queryInstance
    );
  });

  duplicateVisibleMemo.analysis = analysis;
  duplicateVisibleMemo.filter = state.duplicatesFilter;
  duplicateVisibleMemo.search = search;
  duplicateVisibleMemo.result = result;
  return result;
}

async function buildQuarantinePreview() {
  if (!state.folder || !state.quarantineSelected.size || state.quarantineBusy) return;
  state.quarantineBusy = true;
  state.quarantinePlan = null;
  renderDuplicatesPreview();
  try {
    state.quarantinePlan = await invoke("build_quarantine_plan", {
      folder: state.folder,
      selectedPaths: [...state.quarantineSelected],
    });
  } catch (error) {
    state.duplicatesError = String(error);
  } finally {
    state.quarantineBusy = false;
    renderDuplicatesPreview();
  }
}

async function executeQuarantine() {
  if (!state.folder || !state.quarantinePlan?.canExecute || !state.quarantineSelected.size || state.quarantineBusy || analysisReadsBusy()) return;
  state.quarantineBusy = true;
  renderDuplicatesPreview();
  const freedContext = quarantineFreedContext([...state.quarantineSelected]);
  let rescanned = false;
  try {
    const result = await invoke("execute_quarantine", {
      folder: state.folder,
      selectedPaths: [...state.quarantineSelected],
      plannedQuarantineRoot: state.quarantinePlan.quarantineRoot,
    });
    state.duplicatesNotice = `${t("quarantineComplete")}: ${result.moved}`;
    state.quarantineSelected.clear();
    state.quarantinePlan = null;
    state.duplicatesAnalysis = null;
    state.duplicateSelectedId = "";
    await Promise.all([refreshRestoreHistories(), refreshCacheInfo()]);
    state.quarantineBusy = false;
    await scanFolder(false, true);
    rescanned = true;
  } catch (error) {
    state.duplicatesError = String(error);
  } finally {
    state.quarantineBusy = false;
    state.pendingAction = "";
    el.confirmModal.classList.add("hidden");
    render();
  }
  if (rescanned) offerReorganizeAfterQuarantine(freedContext);
}

const REVIEW_FOLDER = "Manager Review";

function inReviewFolder(item) {
  const relative = normalizeRelativeText(item?.relativePath);
  const review = REVIEW_FOLDER.toLowerCase();
  return relative.startsWith(`${review}\\`) || relative.includes(`\\${review}\\`);
}

function parentFolderKey(relativePath) {
  const normalized = normalizeRelativeText(relativePath);
  const index = normalized.lastIndexOf("\\");
  return index > 0 ? normalized.slice(0, index) : "";
}

// Before quarantine: the copies paired with what is removed, and their folders.
function quarantineFreedContext(paths) {
  const removed = new Set(paths.map(dashboardPathKey));
  const partners = new Set();
  for (const group of dashboardDuplicateGroups()) {
    const members = group.members || [];
    if (!members.some((member) => removed.has(dashboardPathKey(member.path)))) continue;
    for (const member of members) {
      if (!removed.has(dashboardPathKey(member.path))) partners.add(dashboardPathKey(member.path));
    }
  }
  for (const finding of state.conflictsAnalysis?.findings || []) {
    const left = dashboardPathKey(finding.left?.path);
    const right = dashboardPathKey(finding.right?.path);
    if (removed.has(left) && !removed.has(right)) partners.add(right);
    if (removed.has(right) && !removed.has(left)) partners.add(left);
  }
  const folders = new Set();
  for (const item of state.items || []) {
    if (removed.has(dashboardPathKey(item.path))) {
      const folder = parentFolderKey(item.relativePath);
      if (folder) folders.add(folder);
    }
  }
  return { partners, folders };
}

// After quarantine and the new scan: ask to organize again when something was freed.
function offerReorganizeAfterQuarantine(context) {
  if (!context || !state.items?.length) return;
  const freed = state.items.filter((item) =>
    context.partners.has(dashboardPathKey(item.path)) && inReviewFolder(item) && eligibleForPlan(item)
  );
  const occupied = new Set(state.items.map((item) => parentFolderKey(item.relativePath)));
  const emptied = [...context.folders].filter((folder) =>
    ![...occupied].some((used) => used === folder || used.startsWith(`${folder}\\`))
  );
  if (!freed.length && !emptied.length) return;
  state.pendingAction = "reorganize";
  el.confirmTitle.textContent = t("reorganizeTitle");
  el.confirmMessage.textContent = t("reorganizeMessage")
    .replace("{packages}", String(freed.length))
    .replace("{folders}", String(emptied.length));
  el.confirmActionBtn.textContent = t("reorganizeAction");
  el.confirmModal.classList.remove("hidden");
  el.confirmModal.setAttribute("aria-hidden", "false");
}

// Selects everything Organize can place and opens the plan; nothing moves
// until the plan is confirmed.
async function reorganizeAfterCleanup() {
  state.pendingAction = "";
  el.confirmModal.classList.add("hidden");
  el.confirmModal.setAttribute("aria-hidden", "true");
  state.selectedForPlan = new Set(state.items.filter(eligibleForPlan).map((item) => item.id));
  state.plan = null;
  state.tab = "manager";
  render();
  // The duplicate/conflict pass that follows a scan must finish first.
  for (let waited = 0; analysisReadsBusy() && waited < 120000; waited += 250) {
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  if (state.selectedForPlan.size) await buildPlan();
}

function openDuplicateDetails() {
  if (!state.duplicateSelectedId || !el.duplicateDetailsModal) return;
  renderDuplicatesPreview();
  el.duplicateDetailsModal.classList.remove("hidden");
  el.duplicateDetailsModal.setAttribute("aria-hidden", "false");
}

function closeDuplicateDetails() {
  if (!el.duplicateDetailsModal) return;
  el.duplicateDetailsModal.classList.add("hidden");
  el.duplicateDetailsModal.setAttribute("aria-hidden", "true");
}

function libraryItemForDuplicateMember(member) {
  if (!member) return null;
  return state.items.find((candidate) =>
    candidate.path === member.path ||
    candidate.relativePath === member.relativePath
  ) || null;
}

function readableContentSource(value) {
  if (value === "the_sims_3_store") return "The Sims 3 Store";
  if (value === "custom_content") return "Custom Content";
  return value || "—";
}

async function loadDuplicateMemberPreview(member) {
  const path = member?.path;
  if (!path || !state.folder || state.packagePreviewLoading[path] || path in state.packagePreviews) {
    return;
  }

  state.packagePreviewLoading[path] = true;
  try {
    state.packagePreviews[path] = await invoke("get_package_preview", {
      folder: state.folder,
      packagePath: path,
    });
  } catch (error) {
    state.packagePreviewErrors[path] = String(error);
    state.packagePreviews[path] = { thumbnailBase64: null, mimeType: null };
  } finally {
    delete state.packagePreviewLoading[path];
    if (el.duplicateDetailsModal && !el.duplicateDetailsModal.classList.contains("hidden")) {
      renderDuplicatesPreview();
    }
    // Share the cached package thumbnails with Conflicts, without loading
    // previews for all findings in a potentially very large scan.
    if (state.tab === "conflicts" &&
        el.conflictDetailsModal && !el.conflictDetailsModal.classList.contains("hidden") &&
        (state.conflictsAnalysis?.findings || []).some(
      (finding) => finding.id === state.conflictSelectedId &&
        (finding.left?.path === path || finding.right?.path === path)
    )) renderConflictsPreview();
  }
}

function appendDuplicateMemberDetails(card, member, label = "") {
  const visual = document.createElement("button");
  visual.type = "button";
  visual.className = "duplicate-member-visual member-thumb-button";
  visual.title = t("previewOpenLocation");
  visual.setAttribute("aria-label", `${t("openLocation")}: ${member?.name || member?.relativePath || ""}`);
  visual.disabled = !member?.path;
  visual.addEventListener("click", () => revealSafe(member?.path));

  const preview = state.packagePreviews[member?.path];
  if (preview?.thumbnailBase64) {
    const image = document.createElement("img");
    image.className = "duplicate-member-thumb";
    image.alt = "";
    image.src = `data:${preview.mimeType || "image/png"};base64,${preview.thumbnailBase64}`;
    visual.appendChild(image);
  } else {
    const fallback = document.createElement("span");
    fallback.className = "duplicate-member-thumb duplicate-member-thumb-fallback";
    fallback.innerHTML = '<i class="fa-regular fa-image" aria-hidden="true"></i>';
    visual.appendChild(fallback);
    if (member?.path && !(member.path in state.packagePreviews) && !state.packagePreviewLoading[member.path]) {
      queueMicrotask(() => loadDuplicateMemberPreview(member));
    }
  }

  const body = document.createElement("div");
  body.className = "duplicate-member-body";

  if (label) {
    const mark = document.createElement("b");
    mark.className = "duplicate-member-mark";
    mark.textContent = label;
    body.appendChild(mark);
  }

  const name = document.createElement("strong");
  name.textContent = member?.name || "—";
  const path = document.createElement("code");
  path.textContent = member?.relativePath || "";
  body.append(name, path);

  const libraryItem = libraryItemForDuplicateMember(member);
  const details = document.createElement("div");
  details.className = "duplicate-member-meta-grid";

  const rows = [
    [t("contentType"), [libraryItem?.category, libraryItem?.subCategory].filter(Boolean).join(" · ") || "—"],
    [t("contentSource"), readableContentSource(libraryItem?.contentSource)],
    [t("scriptedContent"), libraryItem?.scripted ? t("yes") : t("no")],
    [t("resourceCount"), String(member?.resourceCount ?? 0)],
    [t("fileSize"), bytesLabel(member?.size ?? 0)],
    [t("fileHash"), member?.fileSha256 ? `${member.fileSha256.slice(0, 16)}…` : "—"],
  ];

  for (const [keyText, valueText] of rows) {
    const row = document.createElement("div");
    const key = document.createElement("span");
    key.textContent = keyText;
    const value = document.createElement("strong");
    value.textContent = valueText;
    row.append(key, value);
    details.appendChild(row);
  }

  const actions = document.createElement("div");
  actions.className = "duplicate-member-actions";

  body.append(details, actions);
  card.append(visual, body);
}

function buildDuplicateQuarantineActions() {
  const wrap = document.createElement("div");
  wrap.className = "duplicate-quarantine-block";
  const actions = document.createElement("div");
  actions.className = "quarantine-actions";
  const previewButton = document.createElement("button");
  previewButton.type = "button";
  previewButton.className = "secondary-btn";
  previewButton.textContent = t("previewQuarantine");
  previewButton.disabled = !state.quarantineSelected.size || state.quarantineBusy;
  previewButton.addEventListener("click", buildQuarantinePreview);

  const clearButton = document.createElement("button");
  clearButton.type = "button";
  clearButton.className = "secondary-btn";
  clearButton.textContent = t("clearSelection");
  clearButton.disabled = !state.quarantineSelected.size;
  clearButton.addEventListener("click", () => {
    state.quarantineSelected.clear();
    state.quarantinePlan = null;
    renderDuplicatesPreview();
  });
  actions.append(previewButton, clearButton);
  wrap.appendChild(actions);

  if (state.quarantinePlan) {
    const preview = document.createElement("div");
    preview.className = "quarantine-preview";
    const title = document.createElement("h4");
    title.textContent = t("quarantinePreviewOnly");
    const destination = document.createElement("code");
    destination.textContent =
      `${t("quarantineRoot")}: ${state.quarantinePlan.quarantineRoot}`;
    const stats = document.createElement("p");
    stats.textContent =
      `${t("quarantineReady")}: ${state.quarantinePlan.stats?.ready ?? 0} · ${t("blocked")}: ${state.quarantinePlan.stats?.blocked ?? 0}`;
    const manifest = document.createElement("pre");
    manifest.textContent = state.quarantinePlan.manifestPreview || "";
    preview.append(title, destination, stats, manifest);
    if (state.quarantinePlan.canExecute) {
      const execute = document.createElement("button");
      execute.type = "button";
      execute.className = "primary-btn";
      execute.textContent = t("executeQuarantine");
      execute.disabled = state.quarantineBusy || workspaceReadOnly();
      execute.addEventListener("click", () => openConfirm("quarantine"));
      preview.appendChild(execute);
    }
    wrap.appendChild(preview);
  }
  return wrap;
}

function renderDuplicatesPreview() {
  if (!el.duplicatesPreview) return;
  const item = flattenedDuplicateFindings().find(
    (finding) => finding.id === state.duplicateSelectedId
  );

  el.duplicatesPreview.innerHTML = "";
  if (!item) {
    const empty = document.createElement("div");
    empty.className = "preview-empty";
    empty.textContent = t("selectDuplicateFinding");
    el.duplicatesPreview.appendChild(empty);
    return;
  }

  const header = document.createElement("div");
  header.className = "preview-header";
  const title = document.createElement("h3");
  title.textContent = duplicateKindLabel(item.kind);
  const badge = document.createElement("span");
  badge.className = `duplicate-kind duplicate-kind-${item.kind}`;
  badge.textContent = item.findingType === "group"
    ? `${item.members?.length || 0} ${t("packages")}`
    : "2";
  header.append(title, badge);

  const reason = document.createElement("div");
  reason.className = "duplicate-reason";
  const reasonTitle = document.createElement("strong");
  reasonTitle.textContent = t("duplicateReason");
  const reasonText = document.createElement("p");
  reasonText.textContent = duplicateExplanation(item.kind);
  reason.append(reasonTitle, reasonText);

  el.duplicatesPreview.append(header, reason);

  if (item.findingType === "group") {
    const members = item.members || [];
    const quarantineEligible =
      item.kind === "exact_duplicate" || item.kind === "content_duplicate";

    // Actions first, so they are visible without scrolling.
    if (quarantineEligible) {
      const hint = document.createElement("p");
      hint.className = "duplicate-quarantine-hint";
      hint.textContent = t("quarantineHint");
      el.duplicatesPreview.appendChild(hint);
      el.duplicatesPreview.appendChild(buildDuplicateQuarantineActions());
    }

    const listTitle = document.createElement("h4");
    listTitle.textContent = t("duplicateMembers");
    el.duplicatesPreview.appendChild(listTitle);

    // Side by side, like Conflicts: A, B, C...
    const grid = document.createElement("div");
    grid.className = "duplicate-pair duplicate-compare";
    const keeper = quarantineEligible ? duplicateGroupKeeper(item) : { keep: null };
    const recommendedKeeper = quarantineEligible ? recommendDuplicateKeeper(item) : { keep: null };
    members.forEach((member, index) => {
      const card = document.createElement("article");
      const selected = state.quarantineSelected.has(member.path);
      const kept = quarantineEligible && keeper.keep?.path === member.path;
      card.className = (selected ? "quarantine-selected" : "") + (kept ? " kept-copy" : "");
      appendDuplicateMemberDetails(card, member, String.fromCharCode(65 + (index % 26)));

      const body = card.querySelector(".duplicate-member-body");
      const folder = document.createElement("small");
      folder.className = "duplicate-member-folder";
      const memberItem = dashboardItemsByPath().get(dashboardPathKey(member.path));
      const modified = memberItem?.modifiedMs
        ? new Date(memberItem.modifiedMs).toLocaleDateString(state.language === "pt" ? "pt-BR" : state.language === "es" ? "es" : "en")
        : "";
      folder.textContent = [packageFolderLabel(member), modified].filter(Boolean).join(" · ");
      body?.insertBefore(folder, body.querySelector(".duplicate-member-meta-grid"));
      if (recommendedKeeper.keep?.path === member.path) {
        const badge = document.createElement("small");
        badge.className = "duplicate-recommended";
        badge.textContent = `${t("recommended")} · ${recommendedKeeper.reason}`;
        body?.insertBefore(badge, body.querySelector(".duplicate-member-meta-grid"));
      }

      if (quarantineEligible) {
        const actions = card.querySelector(".duplicate-member-actions");
        const keep = document.createElement("button");
        keep.type = "button";
        keep.className = kept ? "primary-btn" : "secondary-btn";
        keep.textContent = kept ? t("keptCopy") : t("keepThisCopy");
        keep.disabled = state.quarantineBusy;
        keep.addEventListener("click", () => {
          state.duplicateKeepChoice[item.id] = member.path;
          state.quarantineSelected.clear();
          for (const other of members) {
            if (other.path !== member.path) state.quarantineSelected.add(other.path);
          }
          state.quarantinePlan = null;
          renderDuplicatesPreview();
        });
        actions?.prepend(keep);

        const selector = document.createElement("label");
        selector.className = "quarantine-member-select";
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.checked = selected;
        checkbox.title = t("selectForQuarantine");
        checkbox.addEventListener("change", () => {
          if (checkbox.checked) state.quarantineSelected.add(member.path);
          else state.quarantineSelected.delete(member.path);
          state.quarantinePlan = null;
          renderDuplicatesPreview();
        });
        selector.appendChild(checkbox);
        card.prepend(selector);
      }
      grid.appendChild(card);
    });
    el.duplicatesPreview.appendChild(grid);
  } else {
    const pair = document.createElement("div");
    pair.className = "duplicate-pair";
    for (const [label, member] of [["A", item.left], ["B", item.right]]) {
      const card = document.createElement("article");
      appendDuplicateMemberDetails(card, member, label);
      pair.appendChild(card);
    }
    el.duplicatesPreview.appendChild(pair);

    const metrics = document.createElement("div");
    metrics.className = "duplicate-metrics";
    const values = [
      [t("sharedResources"), item.sharedResourceCount],
      [t("identicalTgiPayloads"), item.identicalTgiPayloadCount],
      [t("changedSameTgi"), item.changedSameTgiCount],
      [t("sharedStructural"), item.sharedStructuralCount],
      [t("changedTextures"), item.changedTextureCount],
      [t("changedCatalog"), item.changedCatalogCount],
    ];
    for (const [label, value] of values) {
      const row = document.createElement("div");
      const span = document.createElement("span");
      span.textContent = label;
      const strong = document.createElement("strong");
      strong.textContent = String(value ?? 0);
      row.append(span, strong);
      metrics.appendChild(row);
    }
    el.duplicatesPreview.appendChild(metrics);


    if (item.evidence?.length) {
      const evidenceTitle = document.createElement("h4");
      evidenceTitle.textContent = t("evidence");
      const list = document.createElement("ul");
      list.className = "duplicate-evidence";
      for (const evidence of item.evidence) {
        const li = document.createElement("li");
        li.textContent = evidence;
        list.appendChild(li);
      }
      el.duplicatesPreview.append(evidenceTitle, list);
    }
  }
}

function createDuplicateFindingRow(finding) {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.duplicateId = finding.id;
  button.className =
    "duplicate-row" + (finding.id === state.duplicateSelectedId ? " active" : "");

  const main = document.createElement("div");
  main.className = "duplicate-row-main";
  const kind = document.createElement("strong");
  kind.textContent = duplicateKindLabel(finding.kind);
  const names = document.createElement("span");
  names.textContent = finding.findingType === "group"
    ? namesWithFolders(finding.members || [], " · ")
    : namesWithFolders([finding.left, finding.right], " ↔ ");
  names.title = names.textContent;
  main.append(kind, names);

  // Same layout as Conflicts rows: count, then a severity dot.
  const side = document.createElement("div");
  side.className = "conflict-row-side";
  const count = document.createElement("span");
  count.textContent = finding.findingType === "group"
    ? String(finding.members?.length || 0)
    : String(finding.sharedStructuralCount ?? 0);
  count.title = finding.findingType === "group" ? t("packages") : t("sharedResources");
  const dot = document.createElement("span");
  const severity = duplicateSeverity(finding.kind);
  dot.className = `conflict-severity conflict-severity-${severity}`;
  side.append(count, dot);

  button.append(main, side);
  button.addEventListener("click", () => {
    state.duplicateSelectedId = finding.id;
    state.quarantineSelected.clear();
    state.quarantinePlan = null;
    updateActiveVirtualRow(el.duplicatesList, "duplicateId", finding.id, "active");
    openDuplicateDetails();
  });
  return button;
}

function renderDuplicateVirtualRows(findings, force = false) {
  const view = virtualViews.duplicates;
  const changed = view.items !== findings;
  if (changed) {
    view.items = findings;
    view.start = -1;
    view.end = -1;
    el.duplicatesList.scrollTop = 0;
  }

  if (!findings.length) {
    const empty = document.createElement("div");
    empty.className = "list-empty";
    empty.textContent = t("noDuplicateFindings");
    el.duplicatesList.replaceChildren(empty);
    return;
  }

  const { start, end } = virtualRange(el.duplicatesList, findings.length, ANALYSIS_ROW_STRIDE);
  if (!force && !changed && start === view.start && end === view.end) return;
  view.start = start;
  view.end = end;

  const fragment = document.createDocumentFragment();
  if (start > 0) fragment.appendChild(virtualSpacer(start * ANALYSIS_ROW_STRIDE));
  for (let index = start; index < end; index += 1) {
    fragment.appendChild(createDuplicateFindingRow(findings[index]));
  }
  if (end < findings.length) {
    fragment.appendChild(virtualSpacer((findings.length - end) * ANALYSIS_ROW_STRIDE));
  }
  el.duplicatesList.replaceChildren(fragment);
}

function scheduleDuplicateVirtualRows() {
  const view = virtualViews.duplicates;
  if (view.raf) return;
  view.raf = window.requestAnimationFrame(() => {
    view.raf = 0;
    if (state.tab === "duplicates" && state.duplicatesAnalysis) {
      renderDuplicateVirtualRows(visibleDuplicateFindings());
    }
  });
}

function renderDuplicates() {
  if (!el.analyzeDuplicatesBtn) return;
  el.analyzeDuplicatesBtn.disabled =
    !state.folder ||
    analysisReadsBusy() || state.structureBusy || state.toolsBusy;

  el.clearDuplicatesBtn.classList.toggle("hidden", !state.duplicatesAnalysis);
  el.clearDuplicatesBtn.disabled = analysisReadsBusy() || state.auditBusy;
  el.exportDuplicatesBtn.classList.toggle("hidden", !state.folder);
  el.exportDuplicatesBtn.disabled = analysisReadsBusy() || state.auditBusy;
  const stats = state.duplicatesAnalysis?.stats || {};
  el.dupStatPackages.textContent = stats.packagesScanned ?? 0;
  el.dupStatExact.textContent = stats.exactGroups ?? 0;
  el.dupStatContent.textContent = stats.contentGroups ?? 0;
  el.dupStatRetexture.textContent = stats.retextureRelations ?? 0;
  el.dupStatRelated.textContent =
    (stats.recategorizedRelations ?? 0) + (stats.relatedVariantRelations ?? 0);

  if (state.duplicatesBusy) {
    el.duplicatesState.textContent = t("analyzingDuplicates");
    el.duplicatesState.className = "scan-state busy";
  } else if (state.duplicatesError) {
    el.duplicatesState.textContent = `${t("duplicatesFailed")}: ${state.duplicatesError}`;
    el.duplicatesState.className = "scan-state error";
  } else if (state.analysisStatus.duplicates === "queued") {
    el.duplicatesState.textContent = t("analysisQueued");
    el.duplicatesState.className = "scan-state busy";
  } else if (state.duplicatesNotice) {
    el.duplicatesState.textContent = state.duplicatesNotice;
    el.duplicatesState.className = "scan-state";
  } else if (state.duplicatesAnalysis) {
    const unreadable = stats.unreadablePackages ?? 0;
    const parts = [t("duplicatesReady")];
    if (unreadable) parts.push(`${t("unreadablePackages")}: ${unreadable}`);
    if (stats.cacheHits) parts.push(`${t("cacheReused")}: ${stats.cacheHits}`);
    if (stats.cacheMisses) parts.push(`${t("cacheUpdated")}: ${stats.cacheMisses}`);
    if (stats.variantAnalysisTruncated) parts.push(t("variantAnalysisTruncated"));
    el.duplicatesState.textContent = parts.join(" · ");
    el.duplicatesState.className = "scan-state success";
  } else {
    el.duplicatesState.textContent = "";
    el.duplicatesState.className = "scan-state";
  }

  const hasAnalysis = !!state.duplicatesAnalysis;
  el.duplicatesEmpty.classList.toggle("hidden", hasAnalysis);
  el.duplicatesResults.classList.toggle("hidden", !hasAnalysis);
  if (!hasAnalysis) {
    virtualViews.duplicates.items = null;
    renderDuplicatesPreview();
    return;
  }

  const findings = visibleDuplicateFindings();
  if (!findings.some((item) => item.id === state.duplicateSelectedId)) {
    state.duplicateSelectedId = findings[0]?.id || "";
  }
  renderDuplicateVirtualRows(findings);
  if (!el.duplicateDetailsModal || el.duplicateDetailsModal.classList.contains("hidden")) {
    return;
  }
  renderDuplicatesPreview();
}

function renderConflictFilter() {
  if (!el.conflictsFilter) return;
  const options = [
    ["attention", t("conflictNeedsReview")],
    ["all", t("allConflictTypes")],
    ["inactive", t("conflictOutsideLoad")],
    ["script_conflict", t("scriptConflict")],
    ["script_touch_conflict", t("scriptTouchConflict")],
    ["script_family_coexistence", t("scriptFamilyCoexistence")],
    ["store_family_coexistence", t("storeFamilyCoexistence")],
    ["gameplay_override", t("gameplayOverride")],
    ["catalog_override", t("catalogOverride")],
    ["visual_override", t("visualOverride")],
    ["text_override", t("textOverride")],
    ["potential_conflict", t("potentialConflict")],
    ["cas_morph_overlap", t("casMorphOverlap")],
    ["mixed_override", t("mixedOverride")],
    ["shared_identical", t("sharedIdentical")],
    ["intentional_override", t("intentionalOverride")],
    ["ignored_session", t("ignoredSession")],
  ];
  el.conflictsFilter.innerHTML = "";
  for (const [value, label] of options) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    option.selected = state.conflictsFilter === value;
    el.conflictsFilter.appendChild(option);
  }
}

function isInactiveConflictFinding(finding, analysis = state.conflictsAnalysis) {
  return !!analysis?.resourceCfg?.precedenceReliable &&
    ["unmatched", "partially_matched"].includes(finding?.loadOrderStatus);
}

function conflictKindLabel(kind) {
  return {
    shared_identical: t("sharedIdentical"),
    visual_override: t("visualOverride"),
    catalog_override: t("catalogOverride"),
    gameplay_override: t("gameplayOverride"),
    script_conflict: t("scriptConflict"),
    script_touch_conflict: t("scriptTouchConflict"),
    script_family_coexistence: t("scriptFamilyCoexistence"),
    store_family_coexistence: t("storeFamilyCoexistence"),
    text_override: t("textOverride"),
    potential_conflict: t("potentialConflict"),
    cas_morph_overlap: t("casMorphOverlap"),
    mixed_override: t("mixedOverride"),
  }[kind] || kind;
}

function loadOrderExplanation(finding) {
  return {
    resolved_by_priority: t("higherPriorityWins"),
    same_priority: t("samePriorityUnknown"),
    partially_matched: t("partialPriorityUnknown"),
    unmatched: t("unmatchedPriorityUnknown"),
    resource_cfg_missing: t("missingResourceCfg"),
    advanced_cfg_unresolved: t("advancedCfgUnknown"),
  }[finding?.loadOrderStatus] || t("samePriorityUnknown");
}

function conflictExplanation(kind) {
  return {
    shared_identical: t("conflictSamePayloadExplanation"),
    visual_override: t("conflictVisualExplanation"),
    catalog_override: t("conflictCatalogExplanation"),
    gameplay_override: t("conflictGameplayExplanation"),
    script_conflict: t("conflictScriptExplanation"),
    script_touch_conflict: t("conflictScriptTouchExplanation"),
    script_family_coexistence: t("conflictScriptFamilyExplanation"),
    store_family_coexistence: t("conflictStoreFamilyExplanation"),
    text_override: t("conflictTextExplanation"),
    potential_conflict: t("conflictPotentialExplanation"),
    cas_morph_overlap: t("conflictCasMorphExplanation"),
    mixed_override: t("conflictMixedExplanation"),
  }[kind] || "";
}

function visibleConflictFindings() {
  const analysis = state.conflictsAnalysis;
  const findings = analysis?.findings || [];
  const search = state.conflictsSearch.trim().toLocaleLowerCase();
  if (
    conflictVisibleMemo.analysis === analysis &&
    conflictVisibleMemo.filter === state.conflictsFilter &&
    conflictVisibleMemo.search === search &&
    conflictVisibleMemo.marksVersion === conflictMarksVersion
  ) {
    return conflictVisibleMemo.result;
  }

  const queryInstance = normalizedInstanceQuery(search);
  const result = findings.filter((item) => {
    const mark = effectiveConflictMark(item);
    if (state.conflictsFilter === "ignored_session") {
      if (mark !== "ignored") return false;
    } else if (state.conflictsFilter === "intentional_override") {
      if (mark !== "intentional") return false;
    } else {
      if (mark === "ignored") return false;
      const outsideLoadRules = isInactiveConflictFinding(item, analysis);
      // A specific conflict category is an actionable view by default.
      // Inactive overlaps remain accessible in All findings / Outside loading rules.
      if (outsideLoadRules &&
          !["all", "inactive"].includes(state.conflictsFilter)) return false;
      if (state.conflictsFilter === "attention" &&
          (item.severity === "info" || mark === "intentional" ||
           (item.differentPayloadCount === 0 && !(item.scriptEvidence || []).length))) return false;
      if (state.conflictsFilter === "inactive" && !outsideLoadRules) return false;
      if (state.conflictsFilter !== "all" &&
          state.conflictsFilter !== "attention" && state.conflictsFilter !== "inactive") {
        const matchesPrimary = item.kind === state.conflictsFilter;
        const matchesImpact = (item.impactKinds || []).includes(state.conflictsFilter);
        if (!matchesPrimary && !matchesImpact) return false;
      }
    }
    if (!search) return true;

    const values = [
      item.left?.name,
      item.left?.relativePath,
      item.right?.name,
      item.right?.relativePath,
      ...(item.evidence || []).map((evidence) => evidence.instanceHex),
      ...(item.scriptEvidence || []).map((evidence) => evidence.target),
    ].filter(Boolean);
    const haystack = values.join("\n").toLocaleLowerCase();
    if (haystack.includes(search)) return true;
    if (!queryInstance) return false;
    return values.some((value) =>
      /^0x[0-9a-f]+$/i.test(String(value)) &&
      String(value).replace(/^0x/i, "").toUpperCase().padStart(16, "0") === queryInstance
    );
  });

  if (state.conflictsFilter === "attention") {
    const rank = { high: 3, warning: 2, review: 1, info: 0 };
    result.sort((a, b) =>
      (rank[b.severity] || 0) - (rank[a.severity] || 0) ||
      (b.differentPayloadCount || 0) - (a.differentPayloadCount || 0)
    );
  }
  conflictVisibleMemo.analysis = analysis;
  conflictVisibleMemo.filter = state.conflictsFilter;
  conflictVisibleMemo.search = search;
  conflictVisibleMemo.marksVersion = conflictMarksVersion;
  conflictVisibleMemo.result = result;
  return result;
}

function openConflictDetails() {
  if (!state.conflictSelectedId || !el.conflictDetailsModal) return;
  el.conflictDetailsModal.classList.remove("hidden");
  el.conflictDetailsModal.setAttribute("aria-hidden", "false");
  renderConflictsPreview();
  el.conflictDetailsCloseFooterBtn?.focus();
}

function closeConflictDetails() {
  if (!el.conflictDetailsModal) return;
  el.conflictDetailsModal.classList.add("hidden");
  el.conflictDetailsModal.setAttribute("aria-hidden", "true");
}


// --- Conflict correction: "I choose this one to use, the other goes elsewhere"
function conflictCorrectionState(finding) {
  if (!state.conflictCorrection || state.conflictCorrection.findingId !== finding?.id) {
    state.conflictCorrection = {
      findingId: finding?.id || "",
      keepSide: "",
      destinationMode: "quarantine",
      destinationFolder: "",
      error: "",
    };
  }
  return state.conflictCorrection;
}

function conflictCorrectionSides(finding) {
  const correction = conflictCorrectionState(finding);
  if (correction.keepSide === "left") return { keep: finding.left, move: finding.right };
  if (correction.keepSide === "right") return { keep: finding.right, move: finding.left };
  return { keep: null, move: null };
}

function conflictCorrectionOtherCount(finding, movePath) {
  if (!movePath) return 0;
  const key = dashboardPathKey(movePath);
  return (state.conflictsAnalysis?.findings || []).filter((item) =>
    item.id !== finding.id && item.kind !== "shared_identical" &&
    [item.left?.path, item.right?.path].some((path) => dashboardPathKey(path) === key)
  ).length;
}

function conflictCorrectionFolderInsidePackages(folder) {
  if (!folder || !state.folder) return false;
  const normalize = (value) => String(value).replaceAll("/", "\\").replace(/\\+$/, "").toLowerCase();
  const root = normalize(state.folder);
  const chosen = normalize(folder);
  return chosen === root || chosen.startsWith(`${root}\\packages\\`) || chosen === `${root}\\packages`;
}

// Returns a localized blocked reason, or "" when the correction can proceed.
function conflictCorrectionBlockedReason(finding) {
  if (isInactiveConflictFinding(finding)) return t("conflictCorrectionInactive");
  if (finding.kind === "shared_identical" || !(finding.differentPayloadCount > 0)) {
    return t("conflictCorrectionIdentical");
  }
  if (workspaceReadOnly()) return t("conflictCorrectionReadOnly");
  const { keep, move } = conflictCorrectionSides(finding);
  if (!keep || !move) return t("conflictCorrectionChooseKeep");
  if (dashboardPathKey(keep.path) === dashboardPathKey(move.path)) {
    return t("conflictCorrectionIdentical");
  }
  const protectedFolder = protectedFolderFor(move);
  if (protectedFolder) {
    return t("conflictCorrectionProtected").replace("{folder}", protectedFolder);
  }
  const correction = conflictCorrectionState(finding);
  if (correction.destinationMode === "folder") {
    if (!correction.destinationFolder) return t("conflictCorrectionNoFolder");
    if (conflictCorrectionFolderInsidePackages(correction.destinationFolder)) {
      return t("conflictCorrectionInsidePackages");
    }
  }
  return "";
}

async function chooseConflictCorrectionFolder(finding) {
  const selected = await open({
    directory: true,
    multiple: false,
    defaultPath: state.folder || undefined,
    title: t("conflictCorrectionFolder"),
  });
  if (!selected || Array.isArray(selected)) return;
  const correction = conflictCorrectionState(finding);
  correction.destinationFolder = String(selected);
  correction.destinationMode = "folder";
  correction.error = "";
  renderConflictsPreview();
}

function reviewConflictCorrection(finding) {
  if (conflictCorrectionBlockedReason(finding) || state.conflictCorrectionBusy) return;
  const { keep, move } = conflictCorrectionSides(finding);
  const correction = conflictCorrectionState(finding);
  state.pendingConflictCorrection = {
    findingId: finding.id,
    keepPath: keep.path,
    keepName: keep.name || keep.relativePath,
    movePath: move.path,
    moveName: move.name || move.relativePath,
    destinationMode: correction.destinationMode,
    destinationFolder: correction.destinationFolder,
    otherCount: conflictCorrectionOtherCount(finding, move.path),
  };
  openConfirm("conflict_correction");
}

async function executeConflictCorrection() {
  const pending = state.pendingConflictCorrection;
  if (!pending || !state.folder || state.conflictCorrectionBusy || analysisReadsBusy()) return;
  state.conflictCorrectionBusy = true;
  state.quarantineBusy = true;
  renderBusyModal();
  renderConflictsPreview();
  let rescanned = false;
  try {
    if (pending.destinationMode === "folder") {
      await invoke("move_conflict_package", {
        folder: state.folder,
        keepPath: pending.keepPath,
        movePath: pending.movePath,
        destinationFolder: pending.destinationFolder,
      });
    } else {
      const plan = await invoke("build_quarantine_plan", {
        folder: state.folder,
        selectedPaths: [pending.movePath],
      });
      if (!plan?.canExecute) {
        throw new Error(`${t("dashboardQuarantineBlocked")} (${plan?.stats?.blocked ?? 0}).`);
      }
      await invoke("execute_quarantine", {
        folder: state.folder,
        selectedPaths: [pending.movePath],
        plannedQuarantineRoot: plan.quarantineRoot,
      });
    }
    state.notice = t("conflictCorrectionDone")
      .replace("{keep}", pending.keepName)
      .replace("{move}", pending.moveName);
    state.dashboardNotice = state.notice;
    state.conflictsNotice = state.notice;
    state.pendingConflictCorrection = null;
    state.conflictCorrection = null;
    closeConflictDetails();
    await Promise.all([refreshRestoreHistories(), refreshCacheInfo(), refreshManualOperations()]);
    state.conflictCorrectionBusy = false;
    state.quarantineBusy = false;
    state.pendingAction = "";
    el.confirmModal.classList.add("hidden");
    el.confirmModal.setAttribute("aria-hidden", "true");
    await scanFolder(false, true);
    rescanned = true;
  } catch (error) {
    const message = `${t("conflictCorrectionFailed")}: ${String(error)}`;
    if (state.conflictCorrection) state.conflictCorrection.error = message;
    state.conflictsNotice = message;
    state.pendingAction = "";
    el.confirmModal.classList.add("hidden");
    el.confirmModal.setAttribute("aria-hidden", "true");
  } finally {
    state.conflictCorrectionBusy = false;
    state.quarantineBusy = false;
    renderBusyModal();
    render();
  }
  return rescanned;
}

function buildConflictCorrection(finding) {
  const correction = conflictCorrectionState(finding);
  const { keep, move } = conflictCorrectionSides(finding);
  const section = document.createElement("section");
  section.className = "conflict-correction";
  section.setAttribute("aria-label", t("conflictCorrectionTitle"));
  const title = document.createElement("strong");
  title.textContent = t("conflictCorrectionTitle");
  const help = document.createElement("p");
  help.textContent = t("conflictCorrectionHelp");
  section.append(title, help);

  const destinationTitle = document.createElement("strong");
  destinationTitle.className = "conflict-correction-subtitle";
  destinationTitle.textContent = t("conflictCorrectionDestination");
  section.appendChild(destinationTitle);

  const options = document.createElement("div");
  options.className = "conflict-correction-options";
  options.setAttribute("role", "radiogroup");
  options.setAttribute("aria-label", t("conflictCorrectionDestination"));
  for (const [mode, labelKey, helpKey] of [
    ["quarantine", "conflictCorrectionQuarantine", "conflictCorrectionQuarantineHelp"],
    ["folder", "conflictCorrectionFolder", "conflictCorrectionFolderHelp"],
  ]) {
    const label = document.createElement("label");
    label.className = "conflict-correction-option" +
      (correction.destinationMode === mode ? " selected" : "");
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "conflict-correction-destination";
    radio.value = mode;
    radio.checked = correction.destinationMode === mode;
    radio.disabled = state.conflictCorrectionBusy;
    radio.addEventListener("change", () => {
      correction.destinationMode = mode;
      correction.error = "";
      renderConflictsPreview();
    });
    const text = document.createElement("span");
    const strong = document.createElement("strong");
    strong.textContent = t(labelKey);
    const small = document.createElement("small");
    small.textContent = t(helpKey);
    text.append(strong, small);
    label.append(radio, text);
    options.appendChild(label);
  }
  section.appendChild(options);

  if (correction.destinationMode === "folder") {
    const folderRow = document.createElement("div");
    folderRow.className = "conflict-correction-folder";
    const choose = document.createElement("button");
    choose.type = "button";
    choose.className = "secondary-btn";
    choose.textContent = t("conflictCorrectionChooseFolder");
    choose.disabled = state.conflictCorrectionBusy;
    choose.addEventListener("click", () => void chooseConflictCorrectionFolder(finding));
    const chosen = document.createElement("code");
    chosen.textContent = correction.destinationFolder || t("conflictCorrectionNoFolder");
    chosen.title = correction.destinationFolder || "";
    folderRow.append(choose, chosen);
    section.appendChild(folderRow);
    if (correction.destinationFolder &&
        conflictCorrectionFolderInsidePackages(correction.destinationFolder)) {
      const warning = document.createElement("p");
      warning.className = "conflict-correction-warning";
      warning.textContent = t("conflictCorrectionInsidePackages");
      section.appendChild(warning);
    }
  }

  const otherCount = move ? conflictCorrectionOtherCount(finding, move.path) : 0;
  if (otherCount > 0) {
    const warning = document.createElement("p");
    warning.className = "conflict-correction-warning";
    warning.textContent = t("conflictCorrectionMultiple").replace("{count}", String(otherCount));
    section.appendChild(warning);
  }

  const blocked = conflictCorrectionBlockedReason(finding);
  if (blocked && correction.keepSide) {
    const note = document.createElement("p");
    note.className = "conflict-correction-warning";
    note.textContent = blocked;
    section.appendChild(note);
  }
  if (correction.error) {
    const error = document.createElement("p");
    error.className = "conflict-correction-error";
    error.setAttribute("role", "alert");
    error.textContent = correction.error;
    section.appendChild(error);
  }

  const review = document.createElement("button");
  review.type = "button";
  review.className = "primary-btn conflict-correction-review";
  review.textContent = keep && move
    ? `${t("conflictCorrectionReview")}: ${keep.name || keep.relativePath}`
    : t("conflictCorrectionReview");
  review.disabled = !!blocked || state.conflictCorrectionBusy || analysisReadsBusy();
  review.title = blocked || "";
  review.addEventListener("click", () => reviewConflictCorrection(finding));
  section.appendChild(review);
  return section;
}

function renderConflictsPreview() {
  if (!el.conflictsPreview || el.conflictDetailsModal?.classList.contains("hidden")) return;
  const finding = (state.conflictsAnalysis?.findings || []).find(
    (item) => item.id === state.conflictSelectedId
  );

  el.conflictsPreview.innerHTML = "";
  if (!finding) {
    const empty = document.createElement("div");
    empty.className = "preview-empty";
    empty.textContent = t("selectConflictFinding");
    el.conflictsPreview.appendChild(empty);
    return;
  }

  const sessionMark = effectiveConflictMark(finding);
  const isInactive = isInactiveConflictFinding(finding);
  const header = document.createElement("div");
  header.className = "preview-header";
  const title = document.createElement("h3");
  title.textContent = isInactive
    ? t("conflictInactiveOverlap")
    : sessionMark === "intentional" ? t("intentionalOverride") : conflictKindLabel(finding.kind);
  const badge = document.createElement("span");
  badge.className = `conflict-kind conflict-kind-${finding.severity}`;
  badge.textContent = finding.severity?.toUpperCase() || "";
  header.append(title, badge);

  const reason = document.createElement("div");
  reason.className = "conflict-reason";
  const reasonTitle = document.createElement("strong");
  reasonTitle.textContent = t("conflictReason");
  const reasonText = document.createElement("p");
  reasonText.textContent = isInactive
    ? t("conflictInactiveExplanation")
    : conflictExplanation(finding.kind);
  reason.append(reasonTitle, reasonText);
  // Keep the technical type visible, without suggesting it affects gameplay now.
  if (isInactive) {
    const technicalType = document.createElement("p");
    technicalType.textContent = `${t("impact")}: ${conflictKindLabel(finding.kind)}`;
    reason.appendChild(technicalType);
  }

  if (sessionMark) {
    const markNotice = document.createElement("div");
    markNotice.className = "conflict-session-mark";
    markNotice.textContent =
      sessionMark === "intentional" ? t("savedIntentionalOverride") : t("ignoredSession");
    reason.appendChild(markNotice);
  }

  const markActions = document.createElement("div");
  markActions.className = "conflict-mark-actions";
  const intentionalButton = document.createElement("button");
  intentionalButton.type = "button";
  intentionalButton.className = "secondary-btn";
  intentionalButton.textContent = t("markIntentional");
  intentionalButton.title = t("markIntentionalHelp");
  intentionalButton.disabled = isInactive || sessionMark === "intentional" || state.reviewBusy;
  intentionalButton.addEventListener("click", () => setConflictMark(finding, "intentional"));

  const ignoreButton = document.createElement("button");
  ignoreButton.type = "button";
  ignoreButton.className = "secondary-btn";
  ignoreButton.textContent = t("ignoreSession");
  ignoreButton.title = t("ignoreSessionHelp");
  ignoreButton.disabled = sessionMark === "ignored" || state.reviewBusy;
  ignoreButton.addEventListener("click", () => setConflictMark(finding, "ignored"));

  markActions.append(intentionalButton, ignoreButton);
  if (sessionMark) {
    const clearButton = document.createElement("button");
    clearButton.type = "button";
    clearButton.className = "secondary-btn";
    clearButton.textContent = t("clearMark");
    clearButton.addEventListener("click", () => setConflictMark(finding, null));
    markActions.appendChild(clearButton);
  }
  reason.appendChild(markActions);
  const markHelp = document.createElement("div");
  markHelp.className = "conflict-mark-help";
  for (const key of ["markIntentionalHelp", "ignoreSessionHelp", "conflictMarkNoFileChange"]) {
    const line = document.createElement("p");
    line.textContent = t(key);
    markHelp.appendChild(line);
  }
  reason.appendChild(markHelp);

  const pair = document.createElement("div");
  pair.className = "conflict-pair";
  const correction = conflictCorrectionState(finding);
  for (const [label, sideKey, member] of [["A", "left", finding.left], ["B", "right", finding.right]]) {
    const card = document.createElement("article");
    const mark = document.createElement("b");
    mark.textContent = label;
    const visual = document.createElement("button");
    visual.type = "button";
    visual.className = "conflict-member-visual member-thumb-button";
    visual.title = t("previewOpenLocation");
    visual.setAttribute("aria-label", `${t("openLocation")}: ${member?.name || member?.relativePath || ""}`);
    visual.disabled = !member?.path;
    visual.addEventListener("click", () => revealSafe(member?.path));
    const preview = state.packagePreviews[member?.path];
    if (preview?.thumbnailBase64) {
      const image = document.createElement("img");
      image.className = "conflict-member-thumb";
      image.alt = "";
      image.src = `data:${preview.mimeType || "image/png"};base64,${preview.thumbnailBase64}`;
      visual.appendChild(image);
    } else {
      const fallback = document.createElement("span");
      fallback.className = "conflict-member-thumb conflict-member-fallback";
      fallback.textContent = t("conflictPreviewUnavailable");
      visual.appendChild(fallback);
      if (member?.path && !(member.path in state.packagePreviews) &&
          !state.packagePreviewLoading[member.path]) {
        queueMicrotask(() => loadDuplicateMemberPreview(member));
      }
    }
    const name = document.createElement("strong");
    name.className = "conflict-member-name";
    name.textContent = member?.name || "—";
    name.title = name.textContent;
    const path = document.createElement("code");
    path.className = "conflict-member-path";
    path.textContent = member?.relativePath || "";
    path.title = path.textContent;

    const priority = document.createElement("small");
    priority.textContent =
      `${t("loadPriority")}: ${member?.loadPriority ?? "—"}`;

    const rule = document.createElement("small");
    rule.textContent =
      `${t("matchingRule")}: ${member?.loadRule || "—"}`;

    const keepBtn = document.createElement("button");
    keepBtn.type = "button";
    const isKept = correction.keepSide === sideKey;
    keepBtn.className = "secondary-btn conflict-keep-btn" + (isKept ? " selected" : "");
    keepBtn.textContent = isKept ? `✓ ${t("keptThisOne")}` : t("keepThisOne");
    keepBtn.setAttribute("aria-pressed", String(isKept));
    keepBtn.disabled = state.conflictCorrectionBusy;
    keepBtn.addEventListener("click", () => {
      correction.keepSide = sideKey;
      correction.error = "";
      renderConflictsPreview();
    });
    card.classList.toggle("conflict-kept", isKept);
    card.append(mark, visual, name, path, priority, rule, keepBtn);
    pair.appendChild(card);
  }

  const metrics = document.createElement("div");
  metrics.className = "conflict-metrics";
  for (const [label, value] of [
    [t("sharedCount"), finding.sharedResourceCount],
    [t("samePayloadCount"), finding.identicalPayloadCount],
    [t("differentPayloadCount"), finding.differentPayloadCount],
  ]) {
    const row = document.createElement("div");
    const span = document.createElement("span");
    span.textContent = label;
    const strong = document.createElement("strong");
    strong.textContent = String(value ?? 0);
    row.append(span, strong);
    metrics.appendChild(row);
  }

  el.conflictsPreview.append(header, reason, pair, buildConflictCorrection(finding), metrics);

  const loadOrder = document.createElement("div");
  loadOrder.className = "conflict-load-order";
  const loadTitle = document.createElement("strong");
  loadTitle.textContent = t("loadOrder");
  const loadText = document.createElement("p");
  loadText.textContent = loadOrderExplanation(finding);
  loadOrder.append(loadTitle, loadText);

  if (finding.higherPriorityPath) {
    const winner = document.createElement("code");
    winner.textContent = `${t("likelyHigherPriority")}: ${finding.higherPriorityPath}`;
    loadOrder.appendChild(winner);
  }

  if (state.conflictsAnalysis?.resourceCfg?.path) {
    const cfg = document.createElement("code");
    cfg.textContent = `${t("resourceCfg")}: ${state.conflictsAnalysis.resourceCfg.path}`;
    loadOrder.appendChild(cfg);

    const cfgWarnings = state.conflictsAnalysis.resourceCfg.warnings || [];
    if (cfgWarnings.length) {
      const warningTitle = document.createElement("strong");
      warningTitle.textContent = t("resourceCfgWarnings");
      loadOrder.appendChild(warningTitle);

      for (const warning of cfgWarnings) {
        const warningLine = document.createElement("p");
        warningLine.textContent = warning;
        loadOrder.appendChild(warningLine);
      }
    }
  }

  el.conflictsPreview.appendChild(loadOrder);

  if ((finding.scriptEvidence || []).length) {
    const scriptTitle = document.createElement("h4");
    const band = {
      collision_likely: t("scriptRiskCollision"),
      interference_likely: t("scriptRiskInterference"),
      possible: t("scriptRiskPossible"),
      coexistence: t("scriptRiskCoexistence"),
    }[finding.scriptRiskBand] || "";
    scriptTitle.textContent =
      `${t("scriptEvidenceTitle")}${band ? ` · ${band}` : ""}` +
      `${finding.differentPayloadCount === 0 ? ` · ${t("scriptPureBadge")}` : ""}` +
      `${finding.scriptRiskScore != null ? ` · ${finding.scriptRiskScore}/100` : ""}`;
    el.conflictsPreview.appendChild(scriptTitle);
    const scriptNote = document.createElement("p");
    scriptNote.className = "conflict-evidence-note";
    scriptNote.textContent = t("scriptEvidenceNote");
    el.conflictsPreview.appendChild(scriptNote);
    const scriptList = document.createElement("div");
    scriptList.className = "conflict-evidence-list";
    const opLabel = (op) => ({
      defines_type: t("scriptOpDefinesType"),
      assembly_identity: t("scriptOpAssembly"),
      redefines_vanilla_assembly: t("scriptOpRedefinesVanilla"),
      writes_static: t("scriptOpWritesStatic"),
      reads_static: t("scriptOpReadsStatic"),
      writes_field: t("scriptOpWritesField"),
      reads_field: t("scriptOpReadsField"),
      calls_method: t("scriptOpCalls"),
      constructs: t("scriptOpConstructs"),
      references_type: t("scriptOpReferences"),
      adds_interaction: t("scriptOpAddsInteraction"),
      removes_interaction: t("scriptOpRemovesInteraction"),
      defines_interaction: t("scriptOpDefinesInteraction"),
      subscribes_event: t("scriptOpSubscribes"),
      defines_logical: t("scriptOpDefinesLogical"),
      modifies_vanilla_method: t("scriptOpModifiesVanilla"),
      adds_vanilla_method: t("scriptOpAddsVanilla"),
      removes_vanilla_method: t("scriptOpRemovesVanilla"),
      overrides_method: t("scriptOpOverrides"),
    })[op] || op;
    const kindLabel = (kind) => ({
      same_defined_type: t("scriptEvidenceSameDefinedType"),
      shared_defined_type: t("scriptEvidenceSharedDefinedType"),
      family_coexistence: t("scriptEvidenceFamilyCoexistence"),
      core_mod_collision: t("scriptEvidenceCoreModCollision"),
      same_assembly: t("scriptEvidenceSameAssembly"),
      same_logical_identity: t("scriptEvidenceSameLogical"),
      shared_static_write: t("scriptEvidenceStaticWrite"),
      static_write_read: t("scriptEvidenceStaticWriteRead"),
      interaction_removed_added: t("scriptEvidenceInteractionRemovedAdded"),
      interaction_both_removed: t("scriptEvidenceInteractionBothRemoved"),
      same_interaction_definition: t("scriptEvidenceSameInteractionDef"),
      shared_field_write: t("scriptEvidenceSharedFieldWrite"),
      same_method_touched: t("scriptEvidenceSameMethod"),
      same_event: t("scriptEvidenceSameEvent"),
      same_class_touched: t("scriptEvidenceSameClass"),
      vanilla_method_both_modified: t("scriptEvidenceVanillaBothModified"),
      vanilla_method_removed_modified: t("scriptEvidenceVanillaRemovedModified"),
      vanilla_method_both_removed: t("scriptEvidenceVanillaBothRemoved"),
      vanilla_method_both_added: t("scriptEvidenceVanillaBothAdded"),
      vanilla_method_modified_overridden: t("scriptEvidenceVanillaModifiedOverridden"),
      vanilla_method_removed_overridden: t("scriptEvidenceVanillaRemovedOverridden"),
      vanilla_method_modified_interaction: t("scriptEvidenceVanillaModifiedInteraction"),
      vanilla_method_modified_called: t("scriptEvidenceVanillaModifiedCalled"),
      vanilla_method_removed_called: t("scriptEvidenceVanillaRemovedCalled"),
      vanilla_method_added_called: t("scriptEvidenceVanillaAddedCalled"),
      same_virtual_override: t("scriptEvidenceSameVirtualOverride"),
      virtual_override_called: t("scriptEvidenceVirtualOverrideCalled"),
    })[kind] || kind;
    // Player-language explanation per evidence: what the fight is and
    // whether it can be worked around. Never invents a mod setting; it
    // names the exact point to look for in the mods' own options.
    const explainEvidence = (evidence) => {
      const target = String(evidence.target || "");
      const short = (target.split("::").pop() || target)
        .split("(")[0]
        .split(".")
        .pop()
        .trim() || target;
      const direct = new Set([
        "vanilla_method_both_modified",
        "vanilla_method_removed_modified",
        "vanilla_method_both_removed",
        "vanilla_method_both_added",
        "same_defined_type",
        "same_assembly",
        "same_logical_identity",
        "core_mod_collision",
      ]);
      const alteredUse = new Set([
        "vanilla_method_modified_called",
        "vanilla_method_removed_called",
        "vanilla_method_added_called",
        "vanilla_method_modified_overridden",
        "vanilla_method_removed_overridden",
        "vanilla_method_modified_interaction",
      ]);
      const weak = new Set([
        "family_coexistence",
        "shared_defined_type",
        "same_event",
        "same_method_touched",
        "same_class_touched",
      ]);
      let key = "scriptExplainShared";
      if (finding.scriptRiskBand === "coexistence" || weak.has(evidence.kind) || evidence.score <= 35) {
        key = "scriptExplainWeak";
      } else if (direct.has(evidence.kind)) {
        key = "scriptExplainDirect";
      } else if (alteredUse.has(evidence.kind)) {
        key = "scriptExplainAlteredUse";
      }
      return t(key).replaceAll("{short}", short);
    };
    for (const evidence of finding.scriptEvidence) {
      const card = document.createElement("article");
      card.className = "conflict-evidence different";
      const top = document.createElement("div");
      top.className = "conflict-evidence-top";
      const label = document.createElement("strong");
      label.textContent = kindLabel(evidence.kind);
      label.title = label.textContent;
      const impact = document.createElement("span");
      // Coexistence notes carry no risk score, per evidence either.
      impact.textContent =
        finding.scriptRiskBand === "coexistence" ? "" : `${evidence.score}/100`;
      top.append(label, impact);
      const target = document.createElement("code");
      target.textContent = evidence.target;
      target.title = evidence.target;
      const details = document.createElement("div");
      details.className = "conflict-evidence-details";
      for (const [metaLabel, value] of [
        ["A", `${opLabel(evidence.leftOperation)} · ${evidence.leftSource || ""}`],
        ["B", `${opLabel(evidence.rightOperation)} · ${evidence.rightSource || ""}`],
      ]) {
        const row = document.createElement("div");
        const span = document.createElement("span");
        span.textContent = metaLabel;
        const strong = document.createElement("strong");
        strong.textContent = value;
        strong.title = value;
        row.append(span, strong);
        details.appendChild(row);
      }
      const explanation = document.createElement("p");
      explanation.className = "conflict-evidence-note";
      explanation.textContent = explainEvidence(evidence);
      card.append(top, target, explanation, details);
      scriptList.appendChild(card);
    }
    el.conflictsPreview.appendChild(scriptList);
  }

  const evidenceTitle = document.createElement("h4");
  evidenceTitle.textContent = t("evidence");
  el.conflictsPreview.appendChild(evidenceTitle);

  const evidenceList = document.createElement("div");
  evidenceList.className = "conflict-evidence-list";
  const identicalList = document.createElement("div");
  identicalList.className = "conflict-evidence-list";
  const differentHeading = document.createElement("strong");
  differentHeading.className = "conflict-evidence-heading";
  differentHeading.textContent = `${t("conflictDifferentResources")} · ${finding.differentPayloadCount || 0}`;
  el.conflictsPreview.appendChild(differentHeading);

  if (finding.evidenceTruncated) {
    const warning = document.createElement("p");
    warning.className = "conflict-evidence-note";
    warning.textContent = t("conflictEvidenceLimited");
    el.conflictsPreview.appendChild(warning);
  }

  for (const evidence of finding.evidence || []) {
    const card = document.createElement("article");
    card.className = `conflict-evidence ${evidence.samePayload ? "same" : "different"}`;

    const top = document.createElement("div");
    top.className = "conflict-evidence-top";
    const label = document.createElement("strong");
    label.textContent = evidence.resourceLabel;
    const impact = document.createElement("span");
    impact.textContent = conflictKindLabel(evidence.impactKind);
    top.append(label, impact);

    const tgi = document.createElement("code");
    tgi.textContent =
      `${evidence.resourceTypeHex} · ${evidence.groupHex} · ${evidence.instanceHex}`;

    const details = document.createElement("div");
    details.className = "conflict-evidence-details";
    for (const [metaLabel, value] of [
      [t("resourceClass"), evidence.resourceClass],
      [t("payloadA"), evidence.leftPayloadSha256],
      [t("payloadB"), evidence.rightPayloadSha256],
    ]) {
      const row = document.createElement("div");
      const span = document.createElement("span");
      span.textContent = metaLabel;
      const strong = document.createElement("strong");
      strong.textContent =
        typeof value === "string" && value.length > 24 ? `${value.slice(0, 24)}…` : value;
      row.append(span, strong);
      details.appendChild(row);
    }

    card.append(top, tgi, details);
    (evidence.samePayload ? identicalList : evidenceList).appendChild(card);
  }

  if (evidenceList.childElementCount) el.conflictsPreview.appendChild(evidenceList);
  if (identicalList.childElementCount) {
    const identicalSection = document.createElement("details");
    identicalSection.className = "conflict-identical-section";
    const summary = document.createElement("summary");
    summary.textContent = `${t("conflictIdenticalResources")} · ${finding.identicalPayloadCount || 0}`;
    identicalSection.append(summary, identicalList);
    el.conflictsPreview.appendChild(identicalSection);
  }
}

// Folder of a package relative to the scanned root, for telling copies apart.
function packageFolderLabel(member) {
  const relative = String(member?.relativePath || "").replace(/\//g, "\\");
  const index = relative.lastIndexOf("\\");
  return index > 0 ? relative.slice(0, index) : "\\";
}

function namesWithFolders(members, separator) {
  return members
    .map((member) => `${member?.name || "—"} (${packageFolderLabel(member)})`)
    .join(separator);
}

function duplicateSeverity(kind) {
  return kind === "exact_duplicate" || kind === "content_duplicate" ? "warning" : "info";
}

function createConflictFindingRow(finding) {
  const button = document.createElement("button");
  button.type = "button";
  button.title = t("conflictDetailsTitle");
  button.dataset.conflictId = finding.id;
  const sessionMark = effectiveConflictMark(finding);
  const isInactive = isInactiveConflictFinding(finding);
  button.className =
    "conflict-row" +
    (finding.id === state.conflictSelectedId ? " active" : "") +
    (sessionMark === "intentional" ? " intentional" : "") +
    (sessionMark === "ignored" ? " ignored" : "");

  const main = document.createElement("div");
  main.className = "conflict-row-main";
  const kind = document.createElement("strong");
  kind.textContent = isInactive
    ? t("conflictInactiveOverlap")
    : sessionMark === "intentional"
      ? t("intentionalOverride")
      : sessionMark === "ignored"
        ? t("ignoredSession")
        : conflictKindLabel(finding.kind);
  const names = document.createElement("span");
  names.textContent = namesWithFolders([finding.left, finding.right], " ↔ ");
  names.title = names.textContent;
  main.append(kind, names);

  const side = document.createElement("div");
  side.className = "conflict-row-side";
  const count = document.createElement("span");
  count.textContent = String(finding.differentPayloadCount ?? 0);
  const dot = document.createElement("span");
  dot.className = `conflict-severity conflict-severity-${finding.severity}`;
  count.title = t("differentPayloadCount");
  dot.title = isInactive ? t("conflictInactiveExplanation") : (finding.severity || "");
  side.append(count, dot);

  button.append(main, side);
  button.addEventListener("click", () => {
    state.conflictSelectedId = finding.id;
    updateActiveVirtualRow(el.conflictsList, "conflictId", finding.id, "active");
    openConflictDetails();
  });
  return button;
}

function renderConflictVirtualRows(findings, force = false) {
  const view = virtualViews.conflicts;
  const changed = view.items !== findings;
  if (changed) {
    view.items = findings;
    view.start = -1;
    view.end = -1;
    el.conflictsList.scrollTop = 0;
  }

  if (!findings.length) {
    const empty = document.createElement("div");
    empty.className = "list-empty";
    empty.textContent = t("noConflictFindings");
    el.conflictsList.replaceChildren(empty);
    return;
  }

  const { start, end } = virtualRange(el.conflictsList, findings.length, ANALYSIS_ROW_STRIDE);
  if (!force && !changed && start === view.start && end === view.end) return;
  view.start = start;
  view.end = end;

  const fragment = document.createDocumentFragment();
  if (start > 0) fragment.appendChild(virtualSpacer(start * ANALYSIS_ROW_STRIDE));
  for (let index = start; index < end; index += 1) {
    fragment.appendChild(createConflictFindingRow(findings[index]));
  }
  if (end < findings.length) {
    fragment.appendChild(virtualSpacer((findings.length - end) * ANALYSIS_ROW_STRIDE));
  }
  el.conflictsList.replaceChildren(fragment);
}

function scheduleConflictVirtualRows() {
  const view = virtualViews.conflicts;
  if (view.raf) return;
  view.raf = window.requestAnimationFrame(() => {
    view.raf = 0;
    if (state.tab === "conflicts" && state.conflictsAnalysis) {
      renderConflictVirtualRows(visibleConflictFindings());
    }
  });
}

function renderConflicts() {
  if (!el.analyzeConflictsBtn) return;
  el.analyzeConflictsBtn.disabled =
    !state.folder ||
    analysisReadsBusy() || state.structureBusy || state.toolsBusy;

  el.clearConflictsBtn.classList.toggle("hidden", !state.conflictsAnalysis);
  el.clearConflictsBtn.disabled = analysisReadsBusy() || state.auditBusy;
  el.exportConflictsBtn.classList.toggle("hidden", !state.folder);
  el.exportConflictsBtn.disabled = analysisReadsBusy() || state.auditBusy;
  const analysis = state.conflictsAnalysis;
  const stats = analysis?.stats || {};
  // Resource overlap is not an actionable override when neither (or only
  // one) of the files is loaded under the current Resource.cfg rules.
  const needsReview = (analysis?.findings || []).filter(
    (finding) => finding.kind !== "shared_identical" && finding.severity !== "info"
  );
  // needsReview already includes pure-script findings (kind script_touch_conflict).
  el.confStatPairs.textContent = stats.packagePairs ?? 0;
  el.confStatReal.textContent = needsReview.length;
  el.confStatScript.textContent = needsReview.filter(
    (finding) => (finding.impactKinds || []).some((kind) =>
      kind === "script_conflict" || kind === "script_touch_conflict")
  ).length;
  el.confStatPotential.textContent = needsReview.filter(
    (finding) => ["potential_conflict", "cas_morph_overlap"].includes(finding.kind)
  ).length;
  el.confStatShared.textContent = stats.sharedIdentical ?? 0;

  if (state.conflictsBusy) {
    el.conflictsState.textContent = t("analyzingConflicts");
    el.conflictsState.className = "scan-state busy";
  } else if (state.conflictsError) {
    el.conflictsState.textContent = `${t("conflictsFailed")}: ${state.conflictsError}`;
    el.conflictsState.className = "scan-state error";
  } else if (state.analysisStatus.conflicts === "queued") {
    el.conflictsState.textContent = t("analysisQueued");
    el.conflictsState.className = "scan-state busy";
  } else if (state.conflictsNotice) {
    el.conflictsState.textContent = state.conflictsNotice;
    el.conflictsState.className = "scan-state";
  } else if (analysis) {
    const parts = [t("conflictsReady")];
    if (stats.unreadablePackages) parts.push(`${t("unreadablePackages")}: ${stats.unreadablePackages}`);
    if (stats.cacheHits) parts.push(`${t("cacheReused")}: ${stats.cacheHits}`);
    if (stats.cacheMisses) parts.push(`${t("cacheUpdated")}: ${stats.cacheMisses}`);
    if (stats.analysisTruncated) parts.push(t("conflictAnalysisTruncated"));
    if (stats.inactivePairs) parts.push(`${t("conflictInactiveCount")}: ${stats.inactivePairs}`);
    el.conflictsState.textContent = parts.join(" · ");
    el.conflictsState.className = "scan-state success";
  } else {
    el.conflictsState.textContent = "";
    el.conflictsState.className = "scan-state";
  }

  const hasAnalysis = !!analysis;
  el.conflictsEmpty.classList.toggle("hidden", hasAnalysis);
  el.conflictsResults.classList.toggle("hidden", !hasAnalysis);
  if (!hasAnalysis) {
    virtualViews.conflicts.items = null;
    renderConflictsPreview();
    return;
  }

  const findings = visibleConflictFindings();
  if (!findings.some((item) => item.id === state.conflictSelectedId)) {
    // After marking a pair intentional/ignored, it may disappear from the
    // review filter. Close its modal rather than silently jumping to a
    // different pair's details without user action.
    closeConflictDetails();
    state.conflictSelectedId = findings[0]?.id || "";
  }
  renderConflictVirtualRows(findings);
  renderConflictsPreview();
}


function operationBusy(kind) {
  return kind === "scan"
    ? state.scanning
    : kind === "duplicates"
      ? state.duplicatesBusy
      : state.conflictsBusy;
}

function operationUi(kind) {
  return {
    scan: [
      el.scanProgress,
      el.scanProgressBar,
      el.scanProgressText,
      el.scanProgressPercent,
      el.scanProgressCount,
      el.scanCancelBtn,
      el.scanProgressTrack,
    ],
    duplicates: [
      el.duplicatesProgress,
      el.duplicatesProgressBar,
      el.duplicatesProgressText,
      el.duplicatesProgressPercent,
      el.duplicatesProgressCount,
      el.duplicatesCancelBtn,
      el.duplicatesProgressTrack,
    ],
    conflicts: [
      el.conflictsProgress,
      el.conflictsProgressBar,
      el.conflictsProgressText,
      el.conflictsProgressPercent,
      el.conflictsProgressCount,
      el.conflictsCancelBtn,
      el.conflictsProgressTrack,
    ],
  }[kind];
}

function operationPhaseLabel(phase) {
  return {
    starting: t("progressStarting"),
    scanning: t("progressScanning"),
    fingerprinting: t("progressFingerprinting"),
    indexing: t("progressIndexing"),
    comparing: t("progressComparing"),
    cancelling: t("progressCancelling"),
  }[phase] || t("progressStarting");
}

function renderOperationProgress(kind) {
  const ui = operationUi(kind);
  if (!ui) return;
  const [container, bar, text, percentText, countText, cancelButton, track] = ui;
  const status = state.operations[kind];
  const terminal = ["complete", "error", "cancelled"].includes(status?.phase);
  const visible = !terminal && (operationBusy(kind) || status?.running || status?.phase === "cancelling");
  container.classList.toggle("hidden", !visible);
  // Each operation container is a global popup backdrop, not an in-page card.
  container.setAttribute("aria-hidden", String(!visible));
  if (!visible) return;

  const total = Number(status?.total || 0);
  const processed = Math.min(Number(status?.processed || 0), total || Number.MAX_SAFE_INTEGER);
  const percent = total > 0
    ? Math.max(0, Math.min(100, (processed / total) * 100))
    : 0;
  const roundedPercent = Math.round(percent);

  bar.style.width = `${percent}%`;
  track?.setAttribute("aria-valuenow", String(roundedPercent));
  percentText.textContent = `${roundedPercent}%`;
  countText.textContent = total > 0
    ? `${integerLabel(processed)} / ${integerLabel(total)}`
    : "—";
  text.textContent = operationPhaseLabel(status?.phase);

  // Never show status.current here; it contains package file names.
  cancelButton.disabled = !!status?.cancelRequested;
  cancelButton.textContent = status?.cancelRequested ? t("cancelling") : t("cancelAnalysis");
}

function renderAllOperationProgress() {
  renderOperationProgress("scan");
  renderOperationProgress("duplicates");
  renderOperationProgress("conflicts");
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function monitorOperation(kind) {
  while (operationBusy(kind)) {
    try {
      state.operations[kind] = await invoke("get_operation_status", { kind });
      renderOperationProgress(kind);
    } catch (_) {
      // The primary operation result remains authoritative.
    }
    await sleep(180);
  }

  try {
    state.operations[kind] = await invoke("get_operation_status", { kind });
  } catch (_) {}
  renderOperationProgress(kind);
  renderDiagnostics();
}

async function cancelAnalysis(kind) {
  try {
    const changed = await invoke("cancel_operation", { kind });
    state.operations[kind] = await invoke("get_operation_status", { kind });
    if (!changed && !state.operations[kind]?.running) {
      // Backend already finished but the popup stayed up: clear the local
      // busy flag so Cancel always dismisses it and the user can retry.
      if (kind === "scan") state.scanning = false;
      if (kind === "duplicates") state.duplicatesBusy = false;
      if (kind === "conflicts") state.conflictsBusy = false;
      state.analysisPipelineBusy = false;
      state.operations[kind] = null;
      render();
    }
    renderOperationProgress(kind);
  } catch (_) {}
}

function bytesLabel(value) {
  const bytes = Number(value || 0);
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function integerLabel(value) {
  const locale = state.language === "pt" ? "pt-BR" : state.language === "es" ? "es-ES" : "en-US";
  return new Intl.NumberFormat(locale).format(Number(value || 0));
}

const RESTORE_DELETE_BLOCKED = ["PENDING", "RESTORE_ROLLBACK_INCOMPLETE"];

function restoreHistoryStatusLabel(status) {
  if (status === "COMPLETE") return t("restoreStatusComplete");
  if (status === "RESTORED") return t("restoreStatusRestored");
  if (status === "ROLLED_BACK") return t("restoreStatusRolledBack");
  if (status === "PENDING") return t("restoreStatusPending");
  if (status === "RESTORE_ROLLBACK_INCOMPLETE" || status === "ROLLBACK_INCOMPLETE") {
    return t("restoreStatusInterrupted");
  }
  return status || "—";
}

let restoreHistoryRenderKey = null;
function renderRestoreHistory() {
  if (!el.restoreHistoryList) return;
  const key = [JSON.stringify(state.restoreHistory || []), state.restoreHistoryLoading,
    state.restoreHistoryError, state.restoreManifest, state.language,
    workspaceReadOnly(), state.restoreBusy, state.executing,
    state.structureBusy, state.toolsBusy, state.quarantineBusy];
  if (sameRenderKey(restoreHistoryRenderKey, key)) return;
  restoreHistoryRenderKey = key;
  const scrollTop = el.restoreHistoryList.scrollTop;
  el.restoreHistoryList.innerHTML = "";

  if (state.restoreHistoryLoading) {
    const line = document.createElement("div");
    line.className = "restore-history-empty";
    line.textContent = t("restorePreviewing");
    el.restoreHistoryList.appendChild(line);
    return;
  }

  if (!state.restoreHistory.length) {
    const line = document.createElement("div");
    line.className = "restore-history-empty";
    line.textContent = state.restoreHistoryError || t("noRestoreHistory");
    el.restoreHistoryList.appendChild(line);
    return;
  }

  const locked =
    workspaceReadOnly() ||
    state.restoreBusy ||
    state.executing ||
    state.structureBusy ||
    state.toolsBusy ||
    state.quarantineBusy;
  for (const item of state.restoreHistory) {
    const row = document.createElement("div");
    row.className =
      "restore-history-item" +
      (item.path === state.restoreManifest ? " active" : "") +
      (!item.valid || !item.matchesSelectedRoot ? " unavailable" : "");

    const main = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = item.fileName;
    name.title = item.fileName;
    const meta = document.createElement("span");
    meta.textContent = item.valid
      ? `${restoreHistoryStatusLabel(item.status)} · ${item.files} ${t("manifestFiles")}`
      : t("invalidManifest");
    main.append(name, meta);

    const badge = document.createElement("span");
    badge.className = "restore-history-status";
    badge.textContent = item.matchesSelectedRoot
      ? restoreHistoryStatusLabel(item.status)
      : t("differentRoot");

    const actions = document.createElement("div");
    actions.className = "history-record-actions";
    const restore = document.createElement("button");
    restore.type = "button";
    restore.className = "secondary-btn compact-btn";
    restore.textContent = t("restoreRecordAction");
    restore.disabled =
      !item.valid || !item.matchesSelectedRoot || state.restoreBusy || state.structureBusy;
    restore.addEventListener("click", async () => {
      state.restoreManifest = item.path;
      state.restorePlan = null;
      state.restoreError = "";
      state.restoreNotice = "";
      render();
      await previewRestore({ openPreview: true });
    });

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "danger-btn compact-btn";
    remove.textContent = t("deleteHistoryRecord");
    const deleteBlocked = RESTORE_DELETE_BLOCKED.includes(item.status);
    remove.disabled = locked || deleteBlocked;
    if (deleteBlocked) remove.title = t("deleteRecordUnavailableInterrupted");
    remove.addEventListener("click", () => confirmDeleteRestoreHistory(item));

    actions.append(restore, remove);
    row.append(main, badge, actions);
    el.restoreHistoryList.appendChild(row);
  }
  el.restoreHistoryList.scrollTop = scrollTop;
}

const QUARANTINE_RECOVERABLE = ["PENDING", "ROLLBACK_INCOMPLETE", "RESTORE_PENDING", "RESTORE_INCOMPLETE"];

function quarantineStatusLabel(status) {
  if (status === "COMPLETE") return t("quarantineStatusComplete");
  if (status === "RESTORED") return t("quarantineStatusRestored");
  if (status === "ROLLED_BACK") return t("quarantineStatusRolledBack");
  if (QUARANTINE_RECOVERABLE.includes(status)) return t("quarantineStatusInterrupted");
  return status || "—";
}

// Quarantine moves are listed in Restore, next to the restore manifests.
let quarantineHistoryRenderKey = null;
function renderQuarantineHistory() {
  if (!el.restoreQuarantineList) return;
  const items = (state.operationHistory || []).filter((entry) => entry.kind === "quarantine");
  const key = [JSON.stringify(items), state.language, workspaceReadOnly(),
    state.toolsBusy, state.restoreBusy, state.quarantineBusy, state.executing];
  if (sameRenderKey(quarantineHistoryRenderKey, key)) return;
  quarantineHistoryRenderKey = key;
  const scrollTop = el.restoreQuarantineList.scrollTop;
  el.restoreQuarantineList.innerHTML = "";
  if (!items.length) {
    const line = document.createElement("div");
    line.className = "restore-history-empty";
    line.textContent = t("noQuarantineHistory");
    el.restoreQuarantineList.appendChild(line);
    return;
  }
  const locked =
    workspaceReadOnly() ||
    state.toolsBusy ||
    state.restoreBusy ||
    state.quarantineBusy ||
    state.executing;
  for (const item of items) {
    const row = document.createElement("div");
    row.className = "restore-history-item quarantine-history-item";
    const main = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = item.title || t("quarantineHistory");
    const meta = document.createElement("span");
    meta.textContent = [item.timestamp, quarantineStatusLabel(item.status)].filter(Boolean).join(" · ");
    main.append(name, meta);
    const badge = document.createElement("span");
    badge.className = "restore-history-status";
    badge.textContent = quarantineStatusLabel(item.status);
    const actions = document.createElement("div");
    actions.className = "history-record-actions quarantine-history-actions";
    if (item.destination) {
      if (QUARANTINE_RECOVERABLE.includes(item.status)) {
        const recover = document.createElement("button");
        recover.type = "button";
        recover.className = "primary-btn compact-btn";
        recover.textContent = t("recoverQuarantine");
        recover.disabled = locked;
        recover.addEventListener("click", () => confirmQuarantineHistory("recover", item));
        actions.appendChild(recover);
      } else if (item.status === "COMPLETE") {
        const restore = document.createElement("button");
        restore.type = "button";
        restore.className = "secondary-btn compact-btn";
        restore.textContent = t("restoreQuarantine");
        restore.disabled = locked;
        restore.addEventListener("click", () => confirmQuarantineHistory("restore", item));
        actions.appendChild(restore);
      }
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "danger-btn compact-btn";
      remove.textContent = t("deleteHistoryRecord");
      const deleteBlocked = QUARANTINE_RECOVERABLE.includes(item.status);
      remove.disabled = locked || deleteBlocked;
      if (deleteBlocked) remove.title = t("deleteRecordUnavailableInterrupted");
      remove.addEventListener("click", () => confirmDeleteQuarantineHistory(item));
      actions.appendChild(remove);
    }
    row.append(main, badge, actions);
    el.restoreQuarantineList.appendChild(row);
  }
  el.restoreQuarantineList.scrollTop = scrollTop;
}

let restoreHistoryFolder = "";
async function loadRestoreHistory() {
  if (!state.folder) {
    state.restoreHistory = [];
    restoreHistoryFolder = "";
    renderRestoreHistory();
    return;
  }
  // Background refresh on entering Restore: keep the existing rows visible
  // instead of replacing them with a loading row and rebuilding twice.
  state.restoreHistoryLoading = restoreHistoryFolder !== state.folder;
  state.restoreHistoryError = "";
  renderRestoreHistory();
  try {
    state.restoreHistory = await invoke("list_restore_history", { folder: state.folder });
    restoreHistoryFolder = state.folder;
  } catch (error) {
    state.restoreHistory = [];
    state.restoreHistoryError = String(error);
  } finally {
    state.restoreHistoryLoading = false;
    renderRestoreHistory();
  }
}

// Both Restore histories load together: entering the tab and every
// organize/restore/quarantine/delete operation refreshes them, so the
// page needs no manual Refresh buttons.
async function refreshRestoreHistories() {
  await Promise.all([loadRestoreHistory(), refreshOperationHistory()]);
}

async function loadTechnicalDetails(item) {
  if (!item || !state.folder || state.technicalDetailsLoading) return;
  state.technicalDetailsOpen.add(item.path);
  state.technicalDetailsLoading = item.path;
  delete state.technicalDetailsErrors[item.path];
  renderPreview();

  try {
    state.technicalDetails[item.path] = await invoke("get_package_technical_details", {
      folder: state.folder,
      packagePath: item.path,
    });
  } catch (error) {
    state.technicalDetailsErrors[item.path] = String(error);
  } finally {
    state.technicalDetailsLoading = "";
    state.technicalDetailsVersion += 1;
    renderPreview();
    if (state.tab === "manager") renderResults(true);
  }
}

function renderTechnicalDetails(container, item) {
  const isOpen = state.technicalDetailsOpen.has(item.path);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "secondary-btn technical-details-btn";
  button.textContent = isOpen ? t("hideTechnicalDetails") : t("technicalDetails");
  button.disabled =
    state.technicalDetailsLoading === item.path ||
    state.scanning ||
    state.duplicatesBusy ||
    state.conflictsBusy;
  button.addEventListener("click", () => {
    if (state.technicalDetailsOpen.has(item.path)) {
      state.technicalDetailsOpen.delete(item.path);
      renderPreview();
    } else if (state.technicalDetails[item.path]) {
      state.technicalDetailsOpen.add(item.path);
      renderPreview();
    } else {
      loadTechnicalDetails(item);
    }
  });
  container.appendChild(button);

  if (!isOpen && state.technicalDetailsLoading !== item.path) return;

  if (state.technicalDetailsLoading === item.path) {
    const loading = document.createElement("div");
    loading.className = "technical-details-state";
    loading.textContent = t("technicalDetailsLoading");
    container.appendChild(loading);
    return;
  }

  if (state.technicalDetailsErrors[item.path] && !state.technicalDetails[item.path]) {
    const error = document.createElement("div");
    error.className = "technical-details-state error";
    error.textContent = `${t("technicalDetailsError")}: ${state.technicalDetailsErrors[item.path]}`;
    container.appendChild(error);
  }

  const details = state.technicalDetails[item.path];
  if (!details) return;

  if (details.parseError) {
    const parseError = document.createElement("div");
    parseError.className = "technical-details-state error";
    parseError.textContent = details.parseError;
    container.appendChild(parseError);
  }

  const summary = document.createElement("div");
  summary.className = "technical-summary";
  appendMeta(summary, t("fileSha256"), details.fileSha256);
  appendMeta(summary, t("dbpfVersion"), details.dbpfMajor == null ? "—" : `${details.dbpfMajor}.${details.dbpfMinor ?? 0}`);
  appendMeta(summary, t("resources"), details.resourceCount);
  appendMeta(summary, t("cacheReused"), details.cacheHit ? "✓" : "—");
  container.appendChild(summary);

  const mesh = details.mesh;
  const meshSection = document.createElement("section");
  meshSection.className = "mesh-information";
  const meshTitle = document.createElement("h4");
  meshTitle.className = "technical-details-title";
  meshTitle.textContent = t("meshInformation");
  meshSection.appendChild(meshTitle);

  if (!mesh?.hasMeshes) {
    const emptyMesh = document.createElement("div");
    emptyMesh.className = "technical-details-state";
    emptyMesh.textContent = t("meshNoData");
    meshSection.appendChild(emptyMesh);
  } else {
    const meshSummary = document.createElement("div");
    meshSummary.className = "technical-summary";
    appendMeta(
      meshSummary,
      t("meshHighestPolycount"),
      mesh.highestVisibleTriangles == null ? "—" : integerLabel(mesh.highestVisibleTriangles)
    );
    appendMeta(
      meshSummary,
      t("meshHighestVertices"),
      mesh.highestVisibleVertices == null ? "—" : integerLabel(mesh.highestVisibleVertices)
    );
    meshSection.appendChild(meshSummary);

    if ((mesh.lods || []).length) {
      const lodTitle = document.createElement("h5");
      lodTitle.className = "mesh-subtitle";
      lodTitle.textContent = t("meshLods");
      meshSection.appendChild(lodTitle);

      const lodList = document.createElement("div");
      lodList.className = "mesh-lod-list";
      for (const lod of mesh.lods) {
        const row = document.createElement("article");
        row.className = "mesh-lod-row";
        const name = document.createElement("strong");
        name.textContent = lod.lod;
        const counts = document.createElement("span");
        counts.textContent =
          `${t("meshTriangles")}: ${integerLabel(lod.triangles)} · ${t("meshVertices")}: ${integerLabel(lod.vertices)} · ${lod.resourceCount} ${t("resources")}`;
        row.append(name, counts);
        lodList.appendChild(row);
      }
      meshSection.appendChild(lodList);
    }

    const resourceTitle = document.createElement("h5");
    resourceTitle.className = "mesh-subtitle";
    resourceTitle.textContent = t("meshResources");
    meshSection.appendChild(resourceTitle);

    const resourceList = document.createElement("div");
    resourceList.className = "mesh-resource-list";
    for (const resource of mesh.resources || []) {
      const row = document.createElement("article");
      row.className = "mesh-resource-row";
      const top = document.createElement("div");
      const label = document.createElement("strong");
      label.textContent = `${resource.typeLabel} · ${resource.lod}`;
      const shadow = document.createElement("span");
      shadow.textContent = resource.shadow ? t("meshShadow") : resource.groupHex;
      top.append(label, shadow);

      const counts = document.createElement("small");
      counts.textContent =
        `${t("meshTriangles")}: ${resource.triangles == null ? "—" : integerLabel(resource.triangles)} · ${t("meshVertices")}: ${integerLabel(resource.vertices)} · ${t("meshGroups")}: ${resource.groups?.length || 0}`;

      const internal = document.createElement("code");
      internal.textContent = resource.internalName || resource.tgi;
      row.append(top, counts, internal);

      for (const warning of resource.warnings || []) {
        const note = document.createElement("small");
        note.className = "mesh-note";
        note.textContent = warning;
        row.appendChild(note);
      }
      resourceList.appendChild(row);
    }
    meshSection.appendChild(resourceList);

    if ((mesh.warnings || []).length) {
      const warningBox = document.createElement("div");
      warningBox.className = "warning-box mesh-warning-box";
      const warningTitle = document.createElement("strong");
      warningTitle.textContent = t("meshWarnings");
      const list = document.createElement("ul");
      for (const warning of mesh.warnings) {
        const li = document.createElement("li");
        li.textContent = warning;
        list.appendChild(li);
      }
      warningBox.append(warningTitle, list);
      meshSection.appendChild(warningBox);
    }
  }
  container.appendChild(meshSection);

  const title = document.createElement("h4");
  title.className = "technical-details-title";
  title.textContent = t("resourceTechnicalDetails");
  container.appendChild(title);

  const list = document.createElement("div");
  list.className = "technical-resource-list";
  const visibleResources = (details.resources || []).slice(0, 500);
  for (const resource of visibleResources) {
    const row = document.createElement("article");
    row.className = "technical-resource";
    const top = document.createElement("div");
    const label = document.createElement("strong");
    label.textContent = resource.typeLabel;
    const compression = document.createElement("span");
    compression.textContent = resource.compression;
    top.append(label, compression);

    const tgi = document.createElement("code");
    tgi.textContent = resource.tgi;

    const meta = document.createElement("small");
    meta.textContent =
      `${t("diskSize")}: ${bytesLabel(resource.diskSize)} · ${t("memorySize")}: ${bytesLabel(resource.memorySize)}`;

    const hash = document.createElement("code");
    hash.textContent = `${t("payloadHash")}: ${resource.payloadSha256}`;

    row.append(top, tgi, meta, hash);
    list.appendChild(row);
  }
  container.appendChild(list);

  if ((details.resources || []).length > visibleResources.length) {
    const limited = document.createElement("div");
    limited.className = "technical-details-state";
    limited.textContent =
      `${t("showingResourceLimit")}: ${visibleResources.length}/${details.resources.length}`;
    container.appendChild(limited);
  }
}

function structureLocked() {
  return (
    state.structureBusy ||
    state.scanning ||
    state.duplicatesBusy ||
    state.conflictsBusy ||
    state.planning ||
    state.executing ||
    state.restoreBusy ||
    state.auditBusy ||
    state.reviewBusy ||
    state.toolsBusy ||
    !!state.technicalDetailsLoading
  );
}

function selectedStructureEntry() {
  return (state.structureListing?.entries || []).find(
    (entry) => entry.relativePath === state.structureSelectedPath
  ) || null;
}

async function refreshManualOperations() {
  if (!state.folder) {
    state.manualOperations = [];
    return;
  }
  try {
    state.manualOperations = await invoke("list_manual_operations", {
      folder: state.folder,
    });
  } catch (_) {
    state.manualOperations = [];
  }
}

function invalidateAnalysesAfterStructureChange() {
  state.items = [];
  state.stats = null;
  state.selectedId = "";
  state.selectedForPlan.clear();
  state.plan = null;
  state.planError = "";
  state.error = "";
  state.duplicatesAnalysis = null;
  state.duplicatesError = "";
  state.duplicatesNotice = "";
  state.duplicateSelectedId = "";
  state.conflictsAnalysis = null;
  state.conflictsError = "";
  state.conflictsNotice = "";
  state.conflictSelectedId = "";
  state.conflictMarks = {};
  state.technicalDetails = {};
  state.technicalDetailsErrors = {};
  state.technicalDetailsOpen.clear();
  state.packagePreviews = {};
  state.packagePreviewLoading = {};
  state.packagePreviewErrors = {};
  state.restorePlan = null;
  state.restorePreviewOpen = false;
  state.quarantineSelected.clear();
  state.quarantinePlan = null;
  state.lastAuditReport = null;
  state.auditError = "";
}

async function loadStructure(relativePath = state.structureCurrent) {
  if (
    !state.folder ||
    state.structureBusy ||
    state.executing ||
    state.restoreBusy
  ) return;
  state.structureBusy = true;
  state.structureError = "";
  renderStructure();

  try {
    state.structureListing = await invoke("list_structure", {
      folder: state.folder,
      relativePath: relativePath || "",
    });
    state.structureCurrent = state.structureListing?.currentRelativePath || "";
    state.structureSelectedPath = "";
  } catch (error) {
    state.structureError = String(error);
    state.structureListing = null;
    if (relativePath) state.structureCurrent = "";
  } finally {
    state.structureBusy = false;
    // The background Structure refresh also affects shared sidebar controls.
    // Restore their disabled state without requiring a navigation click.
    render();
  }
}

async function loadStructureDirectories() {
  if (!state.folder) {
    state.structureDirectories = [];
    return;
  }
  state.structureDirectories = await invoke("list_structure_directories", {
    folder: state.folder,
  });
}

function renderStructurePreview() {
  if (!el.structurePreview) return;
  const entry = selectedStructureEntry();
  el.structurePreview.innerHTML = "";

  if (!entry) {
    const empty = document.createElement("div");
    empty.className = "preview-empty";
    empty.textContent = t("selectStructureItem");
    el.structurePreview.appendChild(empty);
    return;
  }

  const header = document.createElement("div");
  header.className = "preview-header";
  const name = document.createElement("h3");
  name.textContent = entry.name;
  const badge = document.createElement("span");
  badge.className = "status-badge status-classified";
  badge.textContent = entry.isDirectory ? t("folderType") : t("fileType");
  header.append(name, badge);

  const meta = document.createElement("div");
  meta.className = "preview-meta";
  appendMeta(meta, t("itemType"), entry.isDirectory ? t("folderType") : t("fileType"));
  appendMeta(meta, t("structurePath"), entry.relativePath);
  if (!entry.isDirectory) appendMeta(meta, t("structureSize"), bytesLabel(entry.size));

  const actions = document.createElement("div");
  actions.className = "preview-actions";
  const openButton = document.createElement("button");
  openButton.type = "button";
  openButton.className = "secondary-btn";
  openButton.textContent = t("openStructureLocation");
  openButton.addEventListener("click", () => revealSafe(entry.path));
  actions.appendChild(openButton);

  if (entry.isDirectory) {
    const enterButton = document.createElement("button");
    enterButton.type = "button";
    enterButton.className = "secondary-btn";
    enterButton.textContent = t("currentFolder");
    enterButton.addEventListener("click", () => loadStructure(entry.relativePath));
    actions.appendChild(enterButton);
  }

  el.structurePreview.append(header, meta, actions);
}

let structureListCache = { key: null, scrollTop: 0 };

function renderStructure() {
  if (!el.structureState || state.tab !== "structure") return;

  const hasRoot = !!state.folder;
  const listing = state.structureListing;
  el.structureEmpty.classList.toggle("hidden", hasRoot);
  el.structureResults.classList.toggle("hidden", !hasRoot || !listing);

  el.structureCurrentPath.textContent =
    listing?.currentRelativePath ? `\\${listing.currentRelativePath}` : "\\";
  el.structureCurrentPath.title = el.structureCurrentPath.textContent;

  const locked = structureLocked();
  // The root's parent path is "" (empty but valid): only null means "no parent".
  el.structureUpBtn.disabled =
    !hasRoot || locked || listing?.parentRelativePath == null;
  el.structureRefreshBtn.disabled = !hasRoot || locked;
  const readOnly = workspaceReadOnly();
  el.structureCreateBtn.disabled = !hasRoot || locked || readOnly;

  const selected = selectedStructureEntry();
  el.structureMoveBtn.disabled = !selected || locked || readOnly;
  el.structureRenameBtn.disabled =
    !selected || !selected.isDirectory || locked || readOnly;
  el.structureUndoBtn.disabled =
    !hasRoot || locked || readOnly || !state.manualOperations.length;

  if (state.structureBusy) {
    el.structureState.textContent = t("scanning");
    el.structureState.className = "scan-state busy";
  } else if (state.structureError) {
    el.structureState.textContent = `${t("structureFailed")}: ${state.structureError}`;
    el.structureState.className = "scan-state error";
  } else if (state.structureNotice) {
    el.structureState.textContent = state.structureNotice;
    el.structureState.className = "scan-state success";
  } else {
    el.structureState.textContent = "";
    el.structureState.className = "scan-state";
  }

  if (!listing) {
    structureListCache = { key: null, scrollTop: 0 };
    renderStructurePreview();
    return;
  }

  // The row DOM only depends on folder/listing/language. Selection, busy,
  // error/notice, read-only and manual-operation state are refreshed above
  // and in the preview, so switching back does not rebuild thousands of rows.
  const listKey = [state.folder, listing, state.language];
  if (structureListCache.key &&
      listKey.every((value, index) => value === structureListCache.key[index])) {
    for (const row of el.structureList.querySelectorAll(".structure-row")) {
      row.classList.toggle("active", row.dataset.relativePath === state.structureSelectedPath);
    }
    if (el.structureList.scrollTop !== structureListCache.scrollTop) {
      el.structureList.scrollTop = structureListCache.scrollTop;
    }
    renderStructurePreview();
    return;
  }
  const sameListing = structureListCache.key?.[1] === listing;
  const scrollTop = sameListing ? structureListCache.scrollTop : 0;
  const fragment = document.createDocumentFragment();
  if (!(listing.entries || []).length) {
    const empty = document.createElement("div");
    empty.className = "list-empty";
    empty.textContent = t("structureNoItems");
    fragment.appendChild(empty);
  } else {
    for (const entry of listing.entries || []) {
      const row = document.createElement("button");
      row.type = "button";
      row.className =
        "structure-row" +
        (entry.relativePath === state.structureSelectedPath ? " active" : "");
      row.dataset.relativePath = entry.relativePath;

      const icon = document.createElement("i");
      icon.className = entry.isDirectory
        ? "fa-solid fa-folder"
        : "fa-solid fa-file";

      const main = document.createElement("div");
      main.className = "structure-row-main";
      const name = document.createElement("strong");
      name.textContent = entry.name;
      main.append(name);
      // Drop the "folder"/"file" type word; show the file size inline on the
      // same row (right-aligned) so the icon lines up with the single title row.
      if (!entry.isDirectory) {
        const size = document.createElement("span");
        size.className = "structure-row-size";
        size.textContent = bytesLabel(entry.size);
        main.append(size);
      }

      row.append(icon, main);
      row.addEventListener("click", () => {
        state.structureSelectedPath = entry.relativePath;
        renderStructure();
      });
      row.addEventListener("dblclick", () => {
        if (entry.isDirectory) loadStructure(entry.relativePath);
      });
      fragment.appendChild(row);
    }
  }
  el.structureList.replaceChildren(fragment);
  structureListCache = { key: listKey, scrollTop };
  el.structureList.scrollTop = scrollTop;

  renderStructurePreview();
}

function closeStructureModal() {
  state.structureModalAction = "";
  el.structureModal.classList.add("hidden");
  el.structureModal.setAttribute("aria-hidden", "true");
  el.structureInput.value = "";
}

async function openStructureModal(action) {
  const selected = selectedStructureEntry();
  if (!state.folder || structureLocked() || workspaceReadOnly()) return;
  if ((action === "move" || action === "rename") && !selected) return;
  if (action === "rename" && !selected?.isDirectory) return;

  state.structureModalAction = action;
  el.structureModalActionBtn.disabled = false;
  el.structureInputWrap.classList.toggle("hidden", action === "move");
  el.structureTargetWrap.classList.toggle("hidden", action !== "move");

  if (action === "create") {
    el.structureModalTitle.textContent = t("createFolderTitle");
    el.structureModalMessage.textContent = `${t("createFolderMessage")} ${t("newFolderPathHint")}`;
    el.structureInputLabel.textContent = t("newFolderPath");
    el.structureInput.value = "";
    el.structureModalActionBtn.textContent = t("createFolder");
  } else if (action === "rename") {
    el.structureModalTitle.textContent = t("renameFolderTitle");
    el.structureModalMessage.textContent = t("renameFolderMessage");
    el.structureInputLabel.textContent = t("newFolderName");
    el.structureInput.value = selected?.name || "";
    el.structureModalActionBtn.textContent = t("renameFolder");
  } else {
    el.structureModalTitle.textContent = t("moveTitle");
    el.structureModalMessage.textContent = t("moveMessage");
    el.structureModalActionBtn.textContent = t("moveSelected");

    try {
      await loadStructureDirectories();
    } catch (error) {
      state.structureError = String(error);
      renderStructure();
      return;
    }

    const source = selected?.relativePath || "";
    const sourcePrefix = source ? `${source}\\` : "";
    const sourceParent =
      source.includes("\\") ? source.slice(0, source.lastIndexOf("\\")) : "";

    el.structureTargetSelect.innerHTML = "";
    for (const directory of state.structureDirectories) {
      if (
        selected?.isDirectory &&
        (directory.relativePath === source ||
          (sourcePrefix && directory.relativePath.startsWith(sourcePrefix)))
      ) {
        continue;
      }
      if (directory.relativePath === sourceParent) continue;

      const option = document.createElement("option");
      option.value = directory.relativePath;
      option.textContent =
        directory.relativePath
          ? `${"  ".repeat(directory.depth)}${directory.relativePath}`
          : "\\";
      el.structureTargetSelect.appendChild(option);
    }

    if (!el.structureTargetSelect.options.length) {
      el.structureModalActionBtn.disabled = true;
    }
  }

  el.structureModal.classList.remove("hidden");
  el.structureModal.setAttribute("aria-hidden", "false");
  if (action !== "move") {
    requestAnimationFrame(() => el.structureInput.focus());
  }
}

async function executeStructureAction() {
  const action = state.structureModalAction;
  const selected = selectedStructureEntry();
  if (!action || structureLocked()) return;

  state.structureBusy = true;
  state.structureError = "";
  el.structureModalActionBtn.disabled = true;

  try {
    let result;
    if (action === "create") {
      result = await invoke("create_structure_folder", {
        folder: state.folder,
        parentRelativePath: state.structureCurrent || "",
        nestedPath: el.structureInput.value,
      });
    } else if (action === "rename") {
      result = await invoke("rename_structure_folder", {
        folder: state.folder,
        sourceRelativePath: selected?.relativePath || "",
        newName: el.structureInput.value,
      });
    } else if (action === "move") {
      result = await invoke("move_structure_path", {
        folder: state.folder,
        sourceRelativePath: selected?.relativePath || "",
        targetParentRelativePath: el.structureTargetSelect.value,
      });
    }

    state.structureNotice =
      `${t("structureComplete")}: ${result?.destinationRelativePath || ""}`;
    closeStructureModal();
    if (action === "create") {
      state.plan = null;
      state.planError = "";
      state.lastAuditReport = null;
    } else {
      invalidateAnalysesAfterStructureChange();
    }
    await Promise.all([
      refreshManualOperations(),
      refreshCacheInfo(),
      refreshConflictDecisions(),
    ]);
    state.structureBusy = false;
    await loadStructure(state.structureCurrent);
  } catch (error) {
    state.structureError = String(error);
    el.structureModalMessage.textContent =
      `${t("structureFailed")}: ${state.structureError}`;
  } finally {
    state.structureBusy = false;
    el.structureModalActionBtn.disabled = false;
    render();
  }
}

function toolsOperationLocked() {
  return (
    state.toolsBusy ||
    state.scanning ||
    state.duplicatesBusy ||
    state.conflictsBusy ||
    state.structureBusy ||
    state.toolsBusy ||
    state.planning ||
    state.executing ||
    state.restoreBusy ||
    state.quarantineBusy ||
    !!state.technicalDetailsLoading
  );
}

function workspaceReadOnly() {
  return !!state.workspaceStore?.readOnly;
}

function activeWorkspaceProfile() {
  const store = state.workspaceStore;
  if (!store) return null;
  return (store.profiles || []).find((profile) => profile.id === store.activeProfileId)
    || (store.profiles || [])[0]
    || null;
}

async function loadWorkspaceTools() {
  if (!state.folder) {
    state.workspaceStore = null;
    renderTools();
    return;
  }
  try {
    state.workspaceStore = await invoke("load_workspace", { folder: state.folder });
  } catch (error) {
    state.toolsError = String(error);
  }
  renderTools();
}

async function persistWorkspaceStore() {
  if (!state.folder || !state.workspaceStore) return;
  state.toolsBusy = true;
  state.toolsError = "";
  try {
    state.workspaceStore = await invoke("save_workspace", {
      folder: state.folder,
      store: state.workspaceStore,
    });
    state.plan = null;
    // Packages that became protected leave the current selection.
    for (const item of state.items || []) {
      if (state.selectedForPlan.has(item.id) && !eligibleForPlan(item)) state.selectedForPlan.delete(item.id);
      if (state.selectedForCategorization.has(item.id) && !needsCategorization(item)) {
        state.selectedForCategorization.delete(item.id);
      }
    }
    state.toolsNotice = t("profileSaved");
  } catch (error) {
    state.toolsError = String(error);
  } finally {
    state.toolsBusy = false;
    renderTools();
    render();
  }
}

function toolListItem(title, detail = "", extraClass = "") {
  const row = document.createElement("div");
  row.className = `tools-list-item ${extraClass}`.trim();
  const strong = document.createElement("strong");
  strong.textContent = title;
  strong.title = title;
  row.appendChild(strong);
  if (detail) {
    const small = document.createElement("small");
    small.textContent = detail;
    small.title = detail;
    row.appendChild(small);
  }
  return row;
}

function selectableToolListItem(title, detail, selected, onSelect) {
  const row = toolListItem(title, detail, selected ? "selected selectable" : "selectable");
  const text = document.createElement("div");
  text.className = "tools-list-text";
  text.append(...row.childNodes);
  const { label, checkbox } = selectionCheckbox(selected, t("selected"));
  checkbox.addEventListener("click", (event) => {
    event.stopPropagation();
    onSelect(checkbox.checked, event.shiftKey);
  });
  row.append(label, text);
  row.addEventListener("click", (event) => {
    onSelect(event.shiftKey ? true : !selected, event.shiftKey);
  });
  return row;
}

function ruleCriteriaFromForm() {
  return {
    category: el.ruleCategory.value || null,
    subCategory: el.ruleSubcategory.value || null,
    detectedFrom: el.ruleDetected.value || null,
    nameContains: el.ruleNameContains.value.trim() || null,
    pathContains: el.rulePathContains.value.trim() || null,
  };
}

function ruleMatchesItem(rule, item) {
  const eq = (a, b) => String(a || "").toLowerCase() === String(b || "").toLowerCase();
  if (rule.category && !eq(item.category, rule.category)) return false;
  if (rule.subCategory && !eq(item.subCategory, rule.subCategory)) return false;
  if (rule.detectedFrom
    && !(item.detectedFrom || []).some((value) => eq(value, rule.detectedFrom))) return false;
  if (rule.nameContains
    && !item.name.toLowerCase().includes(rule.nameContains.toLowerCase())) return false;
  if (rule.pathContains
    && !String(item.relativePath || "").toLowerCase()
      .includes(rule.pathContains.toLowerCase())) return false;
  return true;
}

function fillRuleSelect(select, values, placeholder) {
  const current = select.value;
  const options = [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));
  if (current && !options.includes(current)) options.push(current);
  select.innerHTML = "";
  const empty = document.createElement("option");
  empty.value = "";
  empty.textContent = placeholder;
  select.appendChild(empty);
  for (const value of options) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value;
    option.selected = value === current;
    select.appendChild(option);
  }
}

// Category/subcategory/detected choices come from the actual scan, so a
// rule can only pick values that really match in the current language
// instead of free text that silently never matches.
function setRuleSelectValue(select, value) {
  if (value && ![...select.options].some((option) => option.value === value)) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value;
    select.appendChild(option);
  }
  select.value = value || "";
}


// Single-select destination tree picker (Existing folder mode), modelled on
// the protected-folders tree but without checkboxes. Only expanded visible
// nodes are rendered; the tree itself is cached by buildDestinationTree.
function destinationChoicesWithAncestors(choices) {
  const expanded = new Map();
  for (const choice of choices || []) {
    const parts = String(choice || "").split("\\").filter(Boolean);
    for (let depth = 1; depth <= parts.length; depth += 1) {
      const path = parts.slice(0, depth).join("\\");
      if (!expanded.has(path.toLowerCase())) expanded.set(path.toLowerCase(), path);
    }
  }
  return [...expanded.values()].sort((a, b) => a.localeCompare(b));
}

let destinationCountCache = { key: null, paths: [] };
function destinationCountPaths() {
  const prefix = activeWorkspaceProfile()?.destinationPrefix || "";
  const key = [state.items, state.protectedDirectories, prefix];
  if (destinationCountCache.key
      && key.every((value, index) => value === destinationCountCache.key[index])) {
    return destinationCountCache.paths;
  }
  const paths = [];
  for (const item of state.items || []) {
    const parts = String(item.relativePath || "").replaceAll("/", "\\")
      .split("\\").filter(Boolean);
    if (parts[0]?.toLowerCase() === "packages") {
      parts.shift();
      parts.pop();
      const folder = stripDestinationPrefix(parts.join("\\"));
      if (folder) paths.push(folder);
    } else if (item.status === "classified" && item.destinationPath) {
      const destination = stripDestinationPrefix(
        destinationWithoutPackages(item.destinationPath));
      if (destination) paths.push(destination);
    }
  }
  destinationCountCache = { key, paths };
  return paths;
}

const destinationPickers = [];
function createDestinationPicker({ input, tree, alwaysVisible = false, onChange }) {
  if (!input || !tree) return null;
  const picker = {
    input, tree, alwaysVisible, onChange,
    choices: [], countPaths: [], expanded: new Set(), defaultsFor: null,
    query: "", queryDirty: false, open: alwaysVisible, activeKey: "",
    mode: "existing",
  };

  picker.selectedKey = () => normalizeDestinationPath(
    normalizeManualDestination(input.value) || "");
  picker.setData = (choices, countPaths) => {
    picker.choices = choices || [];
    picker.countPaths = countPaths || [];
    if (picker.defaultsFor !== picker.choices) {
      picker.defaultsFor = picker.choices;
      const { roots } = buildDestinationTree(
        { choices: picker.choices, countPaths: picker.countPaths });
      picker.expanded = new Set(roots.map((node) => node.key));
      picker.expandSelectedAncestors();
    }
    if (picker.open) picker.render();
  };
  picker.expandSelectedAncestors = () => {
    const selected = picker.selectedKey();
    if (!selected) return;
    const parts = selected.split("\\");
    for (let depth = 1; depth < parts.length; depth += 1) {
      picker.expanded.add(parts.slice(0, depth).join("\\"));
    }
  };
  picker.setMode = (mode) => {
    picker.mode = mode;
    if (mode !== "existing") {
      picker.open = false;
      tree.classList.add("hidden");
      input.setAttribute("aria-expanded", "false");
    } else if (alwaysVisible) {
      picker.open = true;
      picker.render();
    }
  };
  picker.openTree = () => {
    if (picker.mode !== "existing") return;
    picker.open = true;
    picker.expandSelectedAncestors();
    picker.render();
  };
  picker.close = () => {
    if (alwaysVisible && picker.mode === "existing") return;
    picker.open = false;
    tree.classList.add("hidden");
    input.setAttribute("aria-expanded", "false");
  };
  picker.syncSelection = () => {
    picker.query = "";
    picker.queryDirty = false;
    picker.activeKey = picker.selectedKey();
    picker.expandSelectedAncestors();
    if (picker.open && picker.mode === "existing") picker.render();
  };
  picker.select = (node, { focusInput = true } = {}) => {
    input.value = node.path;
    picker.activeKey = node.key;
    picker.query = "";
    picker.queryDirty = false;
    picker.onChange?.();
    if (!alwaysVisible || picker.mode !== "existing") picker.close();
    else picker.render();
    if (focusInput) input.focus();
  };
  picker.visibleNodes = () => {
    const { roots } = buildDestinationTree(
      { choices: picker.choices, countPaths: picker.countPaths });
    return visibleDestinationNodes(roots, {
      query: picker.queryDirty ? picker.query : "",
      expanded: picker.expanded,
    });
  };
  picker.render = () => {
    if (picker.mode !== "existing" || (!alwaysVisible && !picker.open)) {
      tree.classList.add("hidden");
      input.setAttribute("aria-expanded", "false");
      return;
    }
    tree.classList.remove("hidden");
    input.setAttribute("aria-expanded", "true");
    const scrollTop = tree.scrollTop;
    const focusedKey = tree.contains(document.activeElement)
      ? document.activeElement.dataset?.destinationKey || "" : "";
    const { visible, isExpanded } = picker.visibleNodes();
    const selected = picker.selectedKey();
    if (!visible.some((node) => node.key === picker.activeKey)) {
      picker.activeKey = visible.find((node) => node.key === selected)?.key
        || visible[0]?.key || "";
    }
    tree.replaceChildren();
    if (!visible.length) {
      const empty = document.createElement("div");
      empty.className = "destination-tree-empty";
      empty.textContent = t("protectedTreeNoMatches");
      tree.appendChild(empty);
      return;
    }
    const fragment = document.createDocumentFragment();
    for (const node of visible) {
      const hasChildren = node.children.length > 0;
      const expanded = hasChildren && isExpanded(node);
      const row = document.createElement("div");
      row.className = "destination-tree-row"
        + (node.key === selected ? " selected" : "")
        + (node.key === picker.activeKey ? " active" : "");
      row.setAttribute("role", "treeitem");
      row.setAttribute("aria-level", String(node.depth + 1));
      row.setAttribute("aria-selected", String(node.key === selected));
      if (hasChildren) row.setAttribute("aria-expanded", String(expanded));
      row.tabIndex = node.key === picker.activeKey ? 0 : -1;
      row.dataset.destinationKey = node.key;
      row.style.setProperty("--destination-tree-depth", String(node.depth));
      row.title = manualDestinationPreview(node.path);

      const indent = document.createElement("span");
      indent.className = "destination-tree-indent";
      indent.setAttribute("aria-hidden", "true");
      const chevron = document.createElement("button");
      chevron.type = "button";
      chevron.className = "destination-tree-chevron";
      chevron.disabled = !hasChildren;
      chevron.tabIndex = -1;
      chevron.setAttribute("aria-expanded", String(expanded));
      chevron.setAttribute("aria-label", t(expanded ? "collapseFolder" : "expandFolder")
        .replace("{folder}", node.path));
      chevron.innerHTML = '<i class="fa-solid fa-chevron-right" aria-hidden="true"></i>';
      chevron.addEventListener("click", (event) => {
        event.stopPropagation();
        if (picker.expanded.has(node.key)) picker.expanded.delete(node.key);
        else picker.expanded.add(node.key);
        picker.activeKey = node.key;
        picker.render();
        tree.querySelector(
          `[data-destination-key="${CSS.escape(node.key)}"]`)?.focus();
      });
      const icon = document.createElement("i");
      icon.className = `fa-${expanded ? "solid" : "regular"} fa-folder${expanded ? "-open" : ""} destination-tree-folder-icon`;
      icon.setAttribute("aria-hidden", "true");
      const name = document.createElement("span");
      name.className = "destination-tree-name";
      name.textContent = node.name;
      const count = document.createElement("span");
      count.className = "destination-tree-count";
      count.textContent = node.subtreeCount === 1
        ? t("protectedTreeCountOne")
        : t("protectedTreeCount").replace("{count}", String(node.subtreeCount));
      row.append(indent, chevron, icon, name, count);
      row.addEventListener("click", () => picker.select(node));
      fragment.appendChild(row);
    }
    tree.appendChild(fragment);
    tree.scrollTop = scrollTop;
    if (focusedKey) {
      tree.querySelector(
        `[data-destination-key="${CSS.escape(focusedKey)}"]`)?.focus();
    }
  };
  picker.focusActive = () => {
    picker.openTree();
    tree.querySelector(
      `[data-destination-key="${CSS.escape(picker.activeKey)}"]`)?.focus();
  };
  picker.handleKey = (event) => {
    const { visible } = picker.visibleNodes();
    if (!visible.length) return false;
    const index = Math.max(0, visible.findIndex(
      (node) => node.key === picker.activeKey));
    const node = visible[index];
    const focusNode = (target) => {
      if (!target) return;
      picker.activeKey = target.key;
      picker.render();
      tree.querySelector(
        `[data-destination-key="${CSS.escape(target.key)}"]`)
        ?.focus();
      tree.querySelector(
        `[data-destination-key="${CSS.escape(target.key)}"]`)
        ?.scrollIntoView({ block: "nearest" });
    };
    switch (event.key) {
      case "ArrowDown": focusNode(visible[Math.min(visible.length - 1, index + 1)]); return true;
      case "ArrowUp": focusNode(visible[Math.max(0, index - 1)]); return true;
      case "Home": focusNode(visible[0]); return true;
      case "End": focusNode(visible[visible.length - 1]); return true;
      case "ArrowRight":
        if (node.children.length && !picker.expanded.has(node.key)
            && !picker.queryDirty) {
          picker.expanded.add(node.key);
          focusNode(node);
        } else focusNode(visible[index + 1]);
        return true;
      case "ArrowLeft": {
        if (node.children.length && picker.expanded.has(node.key)
            && !picker.queryDirty) {
          picker.expanded.delete(node.key);
          focusNode(node);
        } else {
          const parentKey = node.key.split("\\").slice(0, -1).join("\\");
          focusNode(visible.find((candidate) => candidate.key === parentKey));
        }
        return true;
      }
      case "Enter":
      case " ":
        if (document.activeElement !== input || event.key === "Enter") {
          picker.select(node);
          return true;
        }
        return false;
      case "Escape":
        picker.close();
        input.focus();
        return true;
      default: return false;
    }
  };

  input.addEventListener("focus", () => picker.openTree());
  input.addEventListener("click", () => picker.openTree());
  input.addEventListener("input", () => {
    if (picker.mode !== "existing") return;
    picker.query = input.value;
    picker.queryDirty = true;
    picker.open = true;
    picker.render();
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" && picker.mode === "existing") {
      event.preventDefault();
      picker.focusActive();
    } else if (event.key === "Escape" && picker.open && !alwaysVisible) {
      event.preventDefault();
      picker.close();
    }
  });
  tree.addEventListener("keydown", (event) => {
    if (picker.handleKey(event)) event.preventDefault();
  });
  destinationPickers.push(picker);
  return picker;
}

document.addEventListener("click", (event) => {
  for (const picker of destinationPickers) {
    if (!picker.alwaysVisible && picker.open
        && !picker.input.contains(event.target)
        && !picker.tree.contains(event.target)) picker.close();
  }
});

let ruleDestinationMode = "existing";
let ruleFromPackageDestinationMode = "existing";
let ruleDestinationChoices = [];
const ruleDestinationPicker = createDestinationPicker({
  input: el.ruleDestination,
  tree: el.ruleDestinationTree,
  onChange: () => renderRulePreview(),
});
const ruleFromPackageDestinationPicker = createDestinationPicker({
  input: el.ruleFromPackageDestination,
  tree: el.ruleFromPackageDestinationTree,
  onChange: () => updateRuleFromPackageDestinationUI(),
});

// Known rule destinations are relative to Packages and to the destination
// prefix: physical Packages folders, classification destinations/categories
// from the scan, and destinations already used by other rules.
function collectRuleDestinationChoices(excludeRuleId = "") {
  const choices = new Map();
  const add = (value, stripPrefix = false) => {
    let destination = destinationWithoutPackages(value);
    if (stripPrefix) destination = stripDestinationPrefix(destination);
    if (destination) choices.set(destination.toLowerCase(), destination);
  };
  for (const item of state.items || []) {
    if (item.status === "classified" && item.destinationPath) add(item.destinationPath, true);
    for (const candidate of item.candidateDestinations || []) add(candidate);
    add([item.category, item.subCategory].filter(Boolean).join("\\"));
    const parts = String(item.relativePath || "").replaceAll("/", "\\")
      .split("\\").filter(Boolean);
    if (parts[0]?.toLowerCase() === "packages") {
      parts.shift();
      parts.pop();
      for (let depth = 1; depth <= parts.length; depth += 1) {
        add(parts.slice(0, depth).join("\\"), true);
      }
    }
  }
  for (const directory of state.protectedDirectories || []) {
    const relative = String(directory.relativePath || "").replaceAll("/", "\\");
    if (/^packages\\/i.test(relative)) add(relative, true);
  }
  for (const rule of activeWorkspaceProfile()?.rules || []) {
    if (rule.id !== excludeRuleId) add(rule.destination);
  }
  return destinationChoicesWithAncestors([...choices.values()]);
}

function validatedRuleDestination(input, mode) {
  const raw = input?.value.trim() || "";
  if (!raw) return { destination: "", error: t("ruleDestinationRequired") };
  const destination = normalizeManualDestination(raw);
  if (!destination) {
    return { destination: "", error: t("categorizationInvalidDestination") };
  }
  if (mode === "existing"
      && !ruleDestinationChoices.some(
        (choice) => choice.toLowerCase() === destination.toLowerCase())) {
    return { destination: "", error: t("ruleDestinationChooseExisting") };
  }
  return { destination, error: "" };
}

function updateRuleDestinationField({ input, preview, existingBtn, newBtn, mode, picker }) {
  if (!input || !preview) return;
  for (const [button, active] of [
    [existingBtn, mode === "existing"],
    [newBtn, mode === "new"],
  ]) {
    button?.classList.toggle("active", active);
    button?.setAttribute("aria-pressed", String(active));
  }
  picker?.setMode(mode);
  input.placeholder = mode === "new"
    ? t("ruleDestinationNewExample")
    : t("ruleDestinationExample");
  const raw = input.value.trim();
  if (!raw) {
    preview.textContent = mode === "new" ? t("ruleDestinationNewHint") : "";
    preview.classList.remove("error");
    input.removeAttribute("aria-invalid");
    return;
  }
  const { destination, error } = validatedRuleDestination(input, mode);
  preview.textContent = error || [
    t("finalDestination").replace(
      "{destination}", manualDestinationPreview(destination)),
    mode === "new" ? t("ruleDestinationNewHint") : "",
  ].filter(Boolean).join(" ");
  preview.classList.toggle("error", !!error);
  input.setAttribute("aria-invalid", String(!!error));
}

function updateRuleDestinationUI() {
  updateRuleDestinationField({
    input: el.ruleDestination,
    preview: el.ruleDestinationPreview,
    existingBtn: el.ruleDestinationExisting,
    newBtn: el.ruleDestinationNew,
    mode: ruleDestinationMode,
    picker: ruleDestinationPicker,
  });
}

function updateRuleFromPackageDestinationUI() {
  updateRuleDestinationField({
    input: el.ruleFromPackageDestination,
    preview: el.ruleFromPackageDestinationPreview,
    existingBtn: el.ruleFromPackageDestinationExisting,
    newBtn: el.ruleFromPackageDestinationNew,
    mode: ruleFromPackageDestinationMode,
    picker: ruleFromPackageDestinationPicker,
  });
}

function inferredRuleDestinationMode(destination) {
  return destination && ruleDestinationChoices.some(
    (choice) => choice.toLowerCase() === destination.toLowerCase())
    ? "existing"
    : destination ? "new" : "existing";
}

function populateRuleSelects() {
  const items = state.items || [];
  fillRuleSelect(el.ruleCategory, items.map((item) => item.category), t("anyCategory"));
  const category = el.ruleCategory.value;
  fillRuleSelect(
    el.ruleSubcategory,
    items
      .filter((item) => !category || item.category === category)
      .map((item) => item.subCategory),
    t("anySubCategory")
  );
  fillRuleSelect(
    el.ruleDetected,
    items.flatMap((item) => item.detectedFrom || []),
    t("anyDetected")
  );
  ruleDestinationChoices = collectRuleDestinationChoices(state.editingRuleId);
  const countPaths = destinationCountPaths();
  ruleDestinationPicker?.setData(ruleDestinationChoices, countPaths);
  ruleFromPackageDestinationPicker?.setData(ruleDestinationChoices, countPaths);
  updateRuleDestinationUI();
  if (!el.ruleFromPackageModal?.classList.contains("hidden")) {
    updateRuleFromPackageDestinationUI();
  }
}

function renderRulePreview() {
  updateRuleDestinationUI();
  if (!el.rulePreview) return;
  const criteria = ruleCriteriaFromForm();
  const hasCriteria = Object.values(criteria).some(Boolean);
  const editing = !!state.editingRuleId;
  if (!hasCriteria && !el.ruleDestination.value.trim() && !editing) {
    el.rulePreview.textContent = "";
    return;
  }
  const profile = activeWorkspaceProfile();
  const rules = profile?.rules || [];
  const editingIndex = rules.findIndex((rule) => rule.id === state.editingRuleId);
  const earlier = (editingIndex >= 0 ? rules.slice(0, editingIndex) : rules)
    .filter((rule) => rule.enabled !== false && rule.destination);
  const matches = (state.items || []).filter((item) => ruleMatchesItem(criteria, item));
  const shadowed = matches.filter((item) =>
    earlier.some((rule) => ruleMatchesItem(rule, item))
  ).length;
  const examples = matches.slice(0, 3).map((item) => item.name).join(", ");
  el.rulePreview.textContent = [
    hasCriteria ? "" : t("ruleCatchAll"),
    `${matches.length} ${t("ruleMatches")}`,
    shadowed ? `${shadowed} ${t("ruleShadowed")}` : "",
    examples,
  ].filter(Boolean).join(" · ");
}

function clearRuleForm() {
  state.editingRuleId = "";
  ruleDestinationMode = "existing";
  for (const input of [el.ruleName, el.ruleCategory, el.ruleSubcategory, el.ruleDetected,
    el.ruleNameContains, el.rulePathContains, el.ruleDestination]) input.value = "";
  el.toolsAddRule.textContent = t("addRule");
  el.toolsCancelRuleEdit.classList.add("hidden");
  renderRulePreview();
}

let protectedSummaryRenderKey = null;
function renderProtectedFoldersSummary() {
  const key = [state.items, state.workspaceStore, state.language, state.folder, state.toolsBusy];
  if (sameRenderKey(protectedSummaryRenderKey, key)) return;
  protectedSummaryRenderKey = key;
  const folders = activeWorkspaceProfile()?.protectedFolders || [];
  // protectedFolderFor returns the first matching entry, so each scanned
  // package counts once even when several protected entries match it.
  const protectedPackages = (state.items || [])
    .filter((item) => protectedFolderFor(item)).length;
  const countLabel = protectedPackages === 1
    ? t("protectedPackagesCountOne")
    : t("protectedPackagesCount").replace("{count}", String(protectedPackages));
  const shown = folders.slice(0, 3).join(", ");
  const more = folders.length > 3
    ? ` ${t("protectedFoldersMore").replace("{count}", String(folders.length - 3))}`
    : "";
  const summary = folders.length
    ? `${shown}${more} · ${countLabel}`
    : `${t("protectedFoldersNone")} · ${countLabel}`;
  for (const element of [el.protectedFoldersSummary, el.protectedFoldersModalSummary]) {
    if (!element) continue;
    element.textContent = summary;
    element.title = folders.join(", ");
  }
  if (el.protectedFoldersManageBtn) {
    el.protectedFoldersManageBtn.disabled = !state.folder || state.toolsBusy;
  }
}

function openProtectedFoldersModal() {
  if (!state.folder || state.toolsBusy) return;
  renderProfileTools();
  el.protectedFoldersModal.classList.remove("hidden");
  el.protectedFoldersModal.setAttribute("aria-hidden", "false");
  el.toolsProtectedSearch?.focus();
  if (!state.protectedDirectories?.length) {
    void loadProtectedDirectories().then(() => {
      if (!el.protectedFoldersModal.classList.contains("hidden")) renderProfileTools();
    });
  }
}

function closeProtectedFoldersModal() {
  el.protectedFoldersModal.classList.add("hidden");
  el.protectedFoldersModal.setAttribute("aria-hidden", "true");
  el.protectedFoldersManageBtn?.focus();
}

let profileToolsRenderKey = null;
function renderProfileTools() {
  if (!el.toolsProtectedList) return;
  const key = [state.folder, state.workspaceStore, state.items, state.language,
    state.toolsBusy, state.editingRuleId, state.protectedDirectories,
    el.toolsProtectedSearch?.value || ""];
  if (sameRenderKey(profileToolsRenderKey, key)) return;
  profileToolsRenderKey = key;
  const store = state.workspaceStore;
  const disabled = !state.folder || state.toolsBusy;
  el.toolsReadOnly.disabled = !state.folder || state.toolsBusy;
  el.toolsReadOnly.checked = !!store?.readOnly;

  const profile = activeWorkspaceProfile();
  el.toolsProfilePrefix.value = profile?.destinationPrefix || "";
  el.toolsProfilePrefix.disabled = disabled || !profile;
  el.toolsSaveProfile.disabled = disabled || !profile;

  renderProtectedChecklist(profile, disabled);
  renderProtectedFoldersSummary();
  for (const element of [el.toolsProtectedSearch, el.toolsChooseProtected,
    el.toolsProtectedExpandAll, el.toolsProtectedCollapseAll]) {
    if (element) element.disabled = disabled || !profile;
  }

  populateRuleSelects();
  el.toolsAddRule.textContent = state.editingRuleId ? t("saveRule") : t("addRule");
  el.toolsCancelRuleEdit.classList.toggle("hidden", !state.editingRuleId);
  renderRulePreview();

  el.toolsRulesList.innerHTML = "";
  const rules = profile?.rules || [];
  rules.forEach((rule, index) => {
    const criteria = [
      rule.category && `category=${rule.category}`,
      rule.subCategory && `sub=${rule.subCategory}`,
      rule.detectedFrom && `resource=${rule.detectedFrom}`,
      rule.nameContains && `name~${rule.nameContains}`,
      rule.pathContains && `path~${rule.pathContains}`,
    ].filter(Boolean).join(" · ");
    // Priority is explicit: the first enabled rule that matches wins.
    const matches = (state.items || []).filter((item) => item.status !== "invalid" && ruleMatches({ ...rule, enabled: true }, item)).length;
    const row = toolListItem(`#${index + 1} ${rule.name || rule.id}`, `${criteria || "*"} → ${rule.destination}`
      + (state.items?.length ? ` · ${t("ruleMatchCount").replace("{count}", String(matches))}` : ""));
    const enabled = document.createElement("input");
    enabled.type = "checkbox";
    enabled.checked = rule.enabled !== false;
    enabled.title = rule.enabled !== false ? "Enabled" : "Disabled";
    enabled.addEventListener("change", async () => {
      rule.enabled = enabled.checked;
      await persistWorkspaceStore();
    });
    row.appendChild(enabled);

    const move = (delta) => async () => {
      const target = index + delta;
      if (target < 0 || target >= rules.length) return;
      [rules[index], rules[target]] = [rules[target], rules[index]];
      await persistWorkspaceStore();
    };
    const up = document.createElement("button");
    up.type = "button";
    up.className = "secondary-btn compact-btn";
    up.textContent = "↑";
    up.title = t("moveRuleUp");
    up.disabled = index === 0;
    up.addEventListener("click", move(-1));
    row.appendChild(up);
    const down = document.createElement("button");
    down.type = "button";
    down.className = "secondary-btn compact-btn";
    down.textContent = "↓";
    down.title = t("moveRuleDown");
    down.disabled = index === rules.length - 1;
    down.addEventListener("click", move(1));
    row.appendChild(down);

    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "secondary-btn compact-btn";
    edit.textContent = t("editRule");
    edit.addEventListener("click", () => {
      state.editingRuleId = rule.id;
      el.ruleName.value = rule.name || "";
      populateRuleSelects();
      setRuleSelectValue(el.ruleCategory, rule.category);
      populateRuleSelects();
      setRuleSelectValue(el.ruleSubcategory, rule.subCategory);
      setRuleSelectValue(el.ruleDetected, rule.detectedFrom);
      el.ruleNameContains.value = rule.nameContains || "";
      el.rulePathContains.value = rule.pathContains || "";
      const destination = stripDestinationPrefix(
        destinationWithoutPackages(rule.destination));
      el.ruleDestination.value = destination;
      ruleDestinationMode = inferredRuleDestinationMode(destination);
      ruleDestinationPicker?.syncSelection();
      renderProfileTools();
    });
    row.appendChild(edit);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "secondary-btn compact-btn";
    remove.textContent = "×";
    remove.title = t("deleteRule");
    remove.addEventListener("click", () => {
      state.pendingRuleItem = rule;
      openConfirm("delete_rule");
    });
    row.appendChild(remove);
    el.toolsRulesList.appendChild(row);
  });
}

// Keeps case, unlike normalizeRelativeText (which lowercases).
function relativeFolderPath(relativePath) {
  return String(relativePath || "").replace(/\//g, "\\").replace(/^\\+|\\+$/g, "");
}

const KNOWN_FRAMEWORK_FOLDERS = ["nraas"];

function protectedCountFor(folder) {
  const name = normalizeRelativeText(folder);
  if (!name) return 0;
  return (state.items || []).filter((item) => {
    const relative = normalizeRelativeText(item.relativePath);
    return relative === name || relative.startsWith(`${name}\\`) || relative.includes(`\\${name}\\`);
  }).length;
}

function isProtectedFolder(profile, folder) {
  const target = folder.toLowerCase();
  return (profile?.protectedFolders || []).some((value) => value.toLowerCase() === target);
}

// Protected folders as a Revo-style checkbox tree: every folder in the
// scan (plus the real directory inventory, so empty/sub folders show too),
// existing protected entries, and recommended framework folders.
function buildProtectedTree(profile) {
  return buildProtectedFolderTree({
    items: state.items,
    directories: state.protectedDirectories,
    entries: profile?.protectedFolders || [],
    knownFrameworkFolders: KNOWN_FRAMEWORK_FOLDERS,
  });
}

async function setProtectedTreeFolders(profile, changes) {
  // changes: [{folder, on}] applied in one workspace save.
  if (!profile || !changes.length) return;
  for (const { folder, on } of changes) {
    if (on) {
      if (!isProtectedFolder(profile, folder)) profile.protectedFolders.push(folder);
    } else {
      profile.protectedFolders = profile.protectedFolders.filter(
        (value) => value.toLowerCase() !== folder.toLowerCase()
      );
    }
  }
  await persistWorkspaceStore();
}

function renderProtectedChecklist(profile, disabled) {
  const container = el.toolsProtectedList;
  const scrollTop = container.scrollTop;
  const active = document.activeElement;
  const focusKey = active && container.contains(active)
    ? active.dataset.protectedTreeFocus || ""
    : "";
  const { roots } = buildProtectedTree(profile);
  const states = protectedFolderTreeStates(profile?.protectedFolders || [], roots);

  // Default: top-level folders expanded so subfolders are visible at once.
  if (state.protectedTreeDefaultsFor !== state.folder) {
    state.protectedTreeDefaultsFor = state.folder;
    state.protectedTreeExpanded = new Set(roots.map((node) => node.key));
  }

  const query = (el.toolsProtectedSearch?.value || "").trim().toLowerCase();
  let visibleKeys = null;
  if (query) {
    visibleKeys = new Set();
    const visit = (node, ancestorMatched) => {
      const matched = ancestorMatched
        || node.path.toLowerCase().includes(query)
        || node.name.toLowerCase().includes(query);
      let descendantMatched = false;
      for (const child of node.children) {
        if (visit(child, matched)) descendantMatched = true;
      }
      if (matched || descendantMatched) visibleKeys.add(node.key);
      return matched || descendantMatched;
    };
    for (const root of roots) visit(root, false);
  }
  const isExpanded = (node) => query
    ? visibleKeys.has(node.key)
    : state.protectedTreeExpanded.has(node.key);

  const visible = [];
  const collect = (node) => {
    if (visibleKeys && !visibleKeys.has(node.key)) return;
    visible.push(node);
    if (isExpanded(node)) {
      for (const child of node.children) collect(child);
    }
  };
  for (const root of roots) collect(root);

  container.innerHTML = "";
  container.setAttribute("aria-label", t("protectedFoldersTitle"));
  if (!visible.length) {
    const empty = document.createElement("div");
    empty.className = "protected-tree-empty";
    empty.textContent = query ? t("protectedTreeNoMatches") : t("protectedChecklistEmpty");
    container.appendChild(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const node of visible) {
    const nodeState = states.get(node.key);
    const hasChildren = node.children.length > 0;
    const expanded = hasChildren && isExpanded(node);
    const row = document.createElement("div");
    row.className = "protected-tree-row";
    row.setAttribute("role", "treeitem");
    row.setAttribute("aria-level", String(node.depth + 1));
    if (hasChildren) row.setAttribute("aria-expanded", String(expanded));
    row.setAttribute("aria-checked",
      nodeState.indeterminate ? "mixed" : String(nodeState.checked));
    row.style.setProperty("--protected-tree-depth", String(node.depth));
    row.title = node.path;

    const indent = document.createElement("span");
    indent.className = "protected-tree-indent";
    indent.setAttribute("aria-hidden", "true");

    const chevron = document.createElement("button");
    chevron.type = "button";
    chevron.className = "protected-tree-chevron";
    chevron.disabled = !hasChildren;
    chevron.dataset.protectedTreeFocus = `chevron:${node.key}`;
    chevron.setAttribute("aria-expanded", String(expanded));
    chevron.setAttribute("aria-label", t(expanded ? "collapseFolder" : "expandFolder")
      .replace("{folder}", node.path));
    chevron.innerHTML = '<i class="fa-solid fa-chevron-right" aria-hidden="true"></i>';
    chevron.addEventListener("click", () => {
      if (state.protectedTreeExpanded.has(node.key)) {
        state.protectedTreeExpanded.delete(node.key);
      } else {
        state.protectedTreeExpanded.add(node.key);
      }
      renderProtectedChecklist(profile, disabled);
    });

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = nodeState.checked;
    checkbox.indeterminate = nodeState.indeterminate;
    if (nodeState.indeterminate) checkbox.setAttribute("aria-checked", "mixed");
    checkbox.disabled = disabled || !profile || !nodeState.editable;
    checkbox.dataset.protectedTreeFocus = `check:${node.key}`;
    const title = nodeState.ancestorEntry
      ? t("protectedByAncestor").replace("{folder}", nodeState.ancestorEntry.raw)
      : nodeState.nameEntry
        ? t("protectedByName").replace("{name}", nodeState.nameEntry.raw)
        : nodeState.indeterminate
          ? t("partiallyProtectedFolder").replace("{folder}", node.path)
          : t(nodeState.checked ? "unprotectFolder" : "protectFolder")
            .replace("{folder}", node.path);
    checkbox.title = title;
    checkbox.setAttribute("aria-label", title);
    checkbox.addEventListener("click", async (event) => {
      const on = checkbox.checked;
      const anchorIndex = event.shiftKey
        ? visible.findIndex((candidate) => candidate.key === state.protectedSelectionAnchorPath)
        : -1;
      if (anchorIndex < 0) {
        state.protectedSelectionAnchorPath = node.key;
        await setProtectedTreeFolders(profile, [{ folder: node.path, on }]);
        return;
      }
      const targetIndex = visible.findIndex((candidate) => candidate.key === node.key);
      const start = Math.min(anchorIndex, targetIndex);
      const end = Math.max(anchorIndex, targetIndex);
      const changes = visible.slice(start, end + 1)
        .filter((candidate) => states.get(candidate.key)?.editable)
        .map((candidate) => ({ folder: candidate.path, on }));
      await setProtectedTreeFolders(profile, changes);
    });

    const icon = document.createElement("i");
    icon.className = `fa-${expanded ? "solid" : "regular"} fa-folder${expanded ? "-open" : ""} protected-tree-folder-icon`;
    icon.setAttribute("aria-hidden", "true");

    const name = document.createElement("span");
    name.className = "protected-tree-name";
    name.textContent = node.name;

    row.append(indent, chevron, checkbox, icon, name);
    if (node.recommended) {
      const tag = document.createElement("em");
      tag.className = "protected-tree-tag recommended";
      tag.textContent = t("recommended");
      row.appendChild(tag);
    }
    if (node.nameOnly) {
      const tag = document.createElement("em");
      tag.className = "protected-tree-tag";
      tag.textContent = t("protectedTreeByName");
      row.appendChild(tag);
    } else if (nodeState.inherited) {
      const tag = document.createElement("em");
      tag.className = "protected-tree-tag";
      tag.textContent = t("protectedTreeInherited");
      row.appendChild(tag);
    }
    if (node.synthetic && !node.inScan && !node.nameOnly) {
      const tag = document.createElement("em");
      tag.className = "protected-tree-tag";
      tag.textContent = t("protectedTreeNotInScan");
      row.appendChild(tag);
    }
    const count = document.createElement("span");
    count.className = "protected-tree-count";
    const total = node.subtreeCount === 1
      ? t("protectedTreeCountOne")
      : t("protectedTreeCount").replace("{count}", String(node.subtreeCount));
    count.textContent = node.directCount && node.directCount !== node.subtreeCount
      ? `${total} · ${t("protectedTreeDirectCount").replace("{count}", String(node.directCount))}`
      : total;
    row.appendChild(count);
    fragment.appendChild(row);
  }
  container.appendChild(fragment);
  container.scrollTop = scrollTop;
  if (focusKey) {
    container.querySelector(`[data-protected-tree-focus="${CSS.escape(focusKey)}"]`)?.focus();
  }
}

function healthCoverageSorted(report) {
  return [...(report?.coverage || [])].sort((a, b) =>
    (b.priority ?? -999999) - (a.priority ?? -999999) ||
    a.relativePath.localeCompare(b.relativePath)
  );
}


function displayWindowsPath(path) {
  return String(path || "").replace(/^\\\\\?\\/, "");
}

function healthGroupRow(group, detailKey) {
  const folder = displayWindowsPath(group.folder || "");
  const row = toolListItem(folder,
    t(detailKey).replace("{count}", String(group.packageCount || 0)).replace("{folder}", folder),
    "tools-health-bad health-group-row");
  if (group.examples?.length) {
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = t("healthUncoveredExamples");
    const list = document.createElement("ul");
    for (const example of group.examples) {
      const li = document.createElement("li");
      li.textContent = displayWindowsPath(example);
      li.title = li.textContent;
      list.appendChild(li);
    }
    details.append(summary, list);
    row.appendChild(details);
  }
  return row;
}

function openHealthModal() {
  el.healthModal.classList.remove("hidden");
  el.healthModal.setAttribute("aria-hidden", "false");
  renderHealthTools();
}

function closeHealthModal() {
  el.healthModal.classList.add("hidden");
  el.healthModal.setAttribute("aria-hidden", "true");
}

function dropEmptyFoldersFromReport(paths) {
  const removed = new Set((paths || []).map((path) => String(path).replaceAll("/", "\\").toLowerCase()));
  if (!removed.size || !state.healthReport) return;
  state.healthReport = {
    ...state.healthReport,
    emptyFolders: (state.healthReport.emptyFolders || []).filter((entry) => {
      const relativePath = typeof entry === "string" ? entry : entry.relativePath;
      return !removed.has(String(relativePath || "").replaceAll("/", "\\").toLowerCase());
    }),
  };
  if (state.healthReport.stats) {
    state.healthReport.stats = {
      ...state.healthReport.stats,
      emptyFolders: state.healthReport.emptyFolders.length,
    };
  }
}

// The popup is only built while it is open, and only again when the report changes.
function renderHealthTools() {
  const report = state.healthReport;
  const open = !!el.healthModal && !el.healthModal.classList.contains("hidden");
  if (el.healthModalMessage) {
    el.healthModalMessage.textContent = state.healthMessage || "";
    el.healthModalMessage.classList.toggle("health-message-error", !!state.healthMessageError);
  }
  if (!open || !el.toolsHealthSummary) return;
  const signature = [report, state.workspaceStore, workspaceReadOnly(), state.toolsBusy, state.language].join("|");
  if (el.toolsHealthSummary.__rendered === report && el.toolsHealthSummary.__signature === signature) return;
  el.toolsHealthSummary.__rendered = report;
  el.toolsHealthSummary.__signature = signature;

  el.toolsHealthSummary.innerHTML = "";
  el.toolsResourcecfg.innerHTML = "";
  el.toolsHealthFindings.innerHTML = "";
  if (el.toolsEmptyFolders) el.toolsEmptyFolders.innerHTML = "";
  if (el.toolsLoadOrderBtn) {
    el.toolsLoadOrderBtn.classList.toggle("hidden", !report?.coverage?.length || !report?.resourceCfg);
    el.toolsLoadOrderBtn.textContent = t("showFullLoadOrder")
      .replace("{count}", String(report?.coverage?.length || 0));
  }
  if (!report) {
    el.toolsHealthSummary.textContent = t("healthLoading");
    return;
  }

  const stats = report.stats || {};
  const loaded = (stats.packages ?? 0) - (stats.resourceCfgUncovered ?? 0);
  for (const [label, value, bad] of [
    [t("packages"), stats.packages],
    [t("healthGameLoads"), Math.max(0, loaded)],
    [t("uncoveredPackages"), stats.resourceCfgUncovered, true],
    [t("invalid"), stats.unreadable, true],
    [t("outsidePackages"), stats.packagesOutsideRoot, true],
    [t("emptyFolders"), stats.emptyFolders],
    ...(stats.contentPatch ? [[t("healthContentPatchStat"), stats.contentPatch, true]] : []),
  ]) {
    const card = document.createElement("article");
    if (bad && value) card.classList.add("health-stat-bad");
    const b = document.createElement("b"); b.textContent = value ?? 0;
    const span = document.createElement("span"); span.textContent = label;
    card.append(b, span); el.toolsHealthSummary.appendChild(card);
  }

  // Resource.cfg: its rules and how many packages each priority loads.
  if (report.resourceCfg) {
    const cfg = report.resourceCfg;
    el.toolsResourcecfg.appendChild(toolListItem("Resource.cfg", displayWindowsPath(cfg.path)));
    const counts = new Map();
    for (const item of report.coverage || []) {
      if (!item.covered) continue;
      const key = `${item.priority ?? "—"}|${item.rule || "—"}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    for (const rule of cfg.rules || []) {
      const count = counts.get(`${rule.priority}|${rule.pattern}`) || 0;
      el.toolsResourcecfg.appendChild(toolListItem(
        `${t("healthPriority")} ${rule.priority} · ${rule.pattern}`,
        t("healthRulePackages").replace("{count}", String(count)).replace("{line}", String(rule.sourceLine))
      ));
    }
    if (!cfg.precedenceReliable) {
      el.toolsResourcecfg.appendChild(toolListItem(t("healthAdvancedCfg"), "", "tools-health-bad"));
    }
  } else {
    el.toolsResourcecfg.appendChild(toolListItem("Resource.cfg", t("missingResourceCfg"), "tools-health-bad"));
  }

  // Problems only: these are the files the game will not load or cannot read.
  const findings = document.createDocumentFragment();
  for (const entry of report.contentPatch || []) {
    const row = toolListItem(entry.relativePath, t("healthContentPatchDetail"), "tools-health-bad");
    row.classList.add("health-content-patch");
    const actions = document.createElement("div");
    actions.className = "health-uncovered-actions";
    const moveBtn = document.createElement("button");
    moveBtn.type = "button"; moveBtn.className = "secondary-btn compact-btn";
    moveBtn.textContent = t("healthMoveToContentPatch");
    moveBtn.disabled = workspaceReadOnly() || state.toolsBusy;
    moveBtn.addEventListener("click", () => {
      state.pendingContentPatch = entry;
      openConfirm("move_content_patch");
    });
    actions.appendChild(moveBtn);
    row.appendChild(actions);
    findings.appendChild(row);
  }
  const uncoveredGroups = report.uncoveredGroups || [];
  if (uncoveredGroups.length) {
    for (const group of uncoveredGroups) {
      const folderLabel = group.folder || t("healthUncoveredRoot");
      const row = toolListItem(folderLabel,
        t("healthUncoveredGroup").replace("{count}", String(group.packageCount)).replace("{folder}", folderLabel),
        "tools-health-bad");
      row.classList.add("health-uncovered-group");
      if (group.examples?.length) {
        const details = document.createElement("details");
        const summary = document.createElement("summary");
        summary.textContent = t("healthUncoveredExamples");
        const list = document.createElement("ul");
        for (const example of group.examples) {
          const li = document.createElement("li"); li.textContent = example; list.appendChild(li);
        }
        details.append(summary, list); row.appendChild(details);
      }
      const actions = document.createElement("div");
      actions.className = "health-uncovered-actions";
      const reasonText = (reason) => t(`healthFixReason_${reason || "missing_cfg"}`)
        .replace("{count}", String(group.moveCollisionCount || 0))
        .replace("{example}", group.moveCollisionExamples?.[0] || "");
      const cfgBtn = document.createElement("button");
      cfgBtn.type = "button"; cfgBtn.className = "secondary-btn compact-btn";
      cfgBtn.textContent = t("healthAddToResourceCfg");
      cfgBtn.disabled = !group.cfgFixAvailable || workspaceReadOnly() || state.toolsBusy;
      cfgBtn.addEventListener("click", () => {
        state.pendingHealthFix = { type: "cfg", group };
        openConfirm("add_resource_cfg_folder");
      });
      actions.appendChild(cfgBtn);
      if (!group.cfgFixAvailable || workspaceReadOnly()) {
        const note = document.createElement("small");
        note.textContent = t("healthCfgFixUnavailable").replace("{reason}",
          reasonText(workspaceReadOnly() ? "read_only" : group.cfgUnavailableReason));
        actions.appendChild(note);
      }
      const moveBtn = document.createElement("button");
      moveBtn.type = "button"; moveBtn.className = "secondary-btn compact-btn";
      moveBtn.textContent = t("healthMoveToPackages");
      moveBtn.disabled = !group.moveAvailable || workspaceReadOnly() || state.toolsBusy;
      moveBtn.addEventListener("click", () => {
        state.pendingHealthFix = { type: "move", group };
        openConfirm("move_uncovered_folder");
      });
      actions.appendChild(moveBtn);
      if (!group.moveAvailable || workspaceReadOnly()) {
        const note = document.createElement("small");
        note.textContent = t("healthMoveUnavailable").replace("{reason}",
          reasonText(workspaceReadOnly() ? "read_only" : group.moveUnavailableReason));
        actions.appendChild(note);
      }
      row.appendChild(actions);
      findings.appendChild(row);
    }
  } else {
    for (const item of (report.coverage || []).filter((item) => !item.covered)) {
      findings.appendChild(toolListItem(item.relativePath, t("healthNotLoadedDetail"), "tools-health-bad"));
    }
  }
  for (const group of report.unreadableGroups || []) {
    findings.appendChild(healthGroupRow(group, "healthUnreadableGroup"));
  }
  for (const group of report.outsideGroups || []) {
    findings.appendChild(healthGroupRow(group, "healthOutsideGroup"));
  }
  el.toolsHealthFindings.appendChild(findings);

  const emptyFolders = (report.emptyFolders || []).map((entry) =>
    typeof entry === "string" ? { relativePath: entry, protected: false } : entry);
  const isProtectedEntry = (entry) => !!entry.protected || !!protectedFolderFor({ relativePath: entry.relativePath });
  const removable = emptyFolders.filter((entry) => !isProtectedEntry(entry));
  const protectedCount = emptyFolders.length - removable.length;
  if (el.toolsEmptyFoldersCount) el.toolsEmptyFoldersCount.textContent = `(${emptyFolders.length})`;
  if (el.toolsEmptyFoldersProtected) {
    el.toolsEmptyFoldersProtected.textContent = protectedCount
      ? t("healthEmptyFoldersProtectedCount").replace("{count}", String(protectedCount)) : "";
  }
  if (el.removeAllEmptyFoldersBtn) {
    el.removeAllEmptyFoldersBtn.disabled = !removable.length || workspaceReadOnly() || state.toolsBusy;
    el.removeAllEmptyFoldersBtn.onclick = () => {
      state.pendingEmptyFolders = removable.map((entry) => entry.relativePath);
      openConfirm("remove_empty_folders");
    };
  }
  if (el.toolsEmptyFolders) {
    if (!emptyFolders.length) {
      el.toolsEmptyFolders.appendChild(toolListItem(t("healthEmptyFoldersNone"), ""));
    }
    for (const entry of emptyFolders) {
      const protectedEntry = isProtectedEntry(entry);
      const row = toolListItem(entry.relativePath,
        protectedEntry ? t("healthEmptyFolderProtected") : t("healthEmptyFolderDetail"),
        "health-empty-folder-row");
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "secondary-btn compact-btn health-empty-folder-remove";
      remove.textContent = t("removeEmptyFolder");
      remove.disabled = protectedEntry || workspaceReadOnly() || state.toolsBusy;
      remove.addEventListener("click", () => {
        state.pendingEmptyFolder = entry.relativePath;
        openConfirm("remove_empty_folder");
      });
      row.appendChild(remove);
      el.toolsEmptyFolders.appendChild(row);
    }
  }
}

// Load order lives in a modal: the equal-height Resource.cfg card only
// shows rules, and the modal virtualizes thousands of coverage rows.
const LOAD_ORDER_ROW_STRIDE = 54;
let loadOrderItems = [];
let loadOrderReturnFocus = null;
let loadOrderFilterCache = { key: null, items: [] };

function loadOrderFilteredItems() {
  const query = (el.loadOrderSearch?.value || "").trim().toLocaleLowerCase();
  const status = el.loadOrderStatusFilter?.value || "all";
  const priority = el.loadOrderPriorityFilter?.value || "all";
  const key = [loadOrderItems, query, status, priority];
  if (loadOrderFilterCache.key
      && key.every((value, index) => value === loadOrderFilterCache.key[index])) {
    return loadOrderFilterCache.items;
  }
  const items = loadOrderItems.filter((item) => {
    if (status === "covered" && !item.covered) return false;
    if (status === "not-covered" && item.covered) return false;
    if (priority !== "all" && String(item.priority ?? "") !== priority) return false;
    if (query && !String(item.relativePath || "").toLocaleLowerCase().includes(query)) return false;
    return true;
  });
  loadOrderFilterCache = { key, items };
  return items;
}

function renderLoadOrderRows(items, force = false) {
  const view = virtualViews.loadOrder;
  const changed = view.items !== items;
  if (changed) {
    view.items = items;
    view.start = -1;
    view.end = -1;
    el.loadOrderList.scrollTop = 0;
  }
  if (el.loadOrderCount) {
    el.loadOrderCount.textContent = t("loadOrderCount")
      .replace("{count}", String(items.length))
      .replace("{total}", String(loadOrderItems.length));
  }
  if (!items.length) {
    view.start = 0;
    view.end = 0;
    const empty = document.createElement("div");
    empty.className = "list-empty";
    empty.textContent = t("noResults");
    el.loadOrderList.replaceChildren(empty);
    return;
  }
  const { start, end } = virtualRange(el.loadOrderList, items.length, LOAD_ORDER_ROW_STRIDE);
  if (!force && !changed && start === view.start && end === view.end) return;
  view.start = start;
  view.end = end;
  const fragment = document.createDocumentFragment();
  if (start > 0) fragment.appendChild(virtualSpacer(start * LOAD_ORDER_ROW_STRIDE));
  for (let index = start; index < end; index += 1) {
    const item = items[index];
    const row = toolListItem(item.relativePath,
      item.covered
        ? `${t("healthPriority")} ${item.priority ?? "—"} · ${item.rule || "—"}`
        : t("healthNotLoadedDetail"),
      `load-order-row${item.covered ? "" : " tools-health-bad"}`);
    fragment.appendChild(row);
  }
  if (end < items.length) {
    fragment.appendChild(virtualSpacer((items.length - end) * LOAD_ORDER_ROW_STRIDE));
  }
  const scrollTop = el.loadOrderList.scrollTop;
  el.loadOrderList.replaceChildren(fragment);
  if (el.loadOrderList.scrollTop !== scrollTop) {
    el.loadOrderList.scrollTop = scrollTop;
  }
}

function refreshLoadOrderList() {
  // Only opening or changing search/filters resets to the top; scrolling
  // reuses the cached filtered array and never resets.
  if (el.loadOrderList) el.loadOrderList.scrollTop = 0;
  virtualViews.loadOrder.start = -1;
  virtualViews.loadOrder.end = -1;
  renderLoadOrderRows(loadOrderFilteredItems(), true);
}

function scheduleLoadOrderRows() {
  const view = virtualViews.loadOrder;
  if (view.raf) return;
  view.raf = window.requestAnimationFrame(() => {
    view.raf = 0;
    if (!el.loadOrderModal.classList.contains("hidden")) {
      renderLoadOrderRows(loadOrderFilteredItems());
    }
  });
}

function openLoadOrderModal() {
  if (!state.healthReport?.coverage?.length) return;
  loadOrderReturnFocus = document.activeElement;
  loadOrderItems = healthCoverageSorted(state.healthReport);
  loadOrderFilterCache = { key: null, items: [] };
  virtualViews.loadOrder.items = null;
  if (el.loadOrderSummary) el.loadOrderSummary.textContent = t("loadOrderSummary");
  if (el.loadOrderSearch) {
    el.loadOrderSearch.value = "";
    el.loadOrderSearch.placeholder = t("loadOrderSearch");
  }
  if (el.loadOrderStatusFilter) {
    el.loadOrderStatusFilter.replaceChildren(
      new Option(t("loadOrderAll"), "all"),
      new Option(t("loadOrderCovered"), "covered"),
      new Option(t("loadOrderNotCovered"), "not-covered"),
    );
  }
  if (el.loadOrderPriorityFilter) {
    const priorities = [...new Set(loadOrderItems
      .map((item) => item.priority).filter((value) => value != null))]
      .sort((a, b) => b - a);
    el.loadOrderPriorityFilter.replaceChildren(
      new Option(t("loadOrderAllPriorities"), "all"),
      ...priorities.map((priority) => new Option(`${t("healthPriority")} ${priority}`, String(priority))),
    );
  }
  el.loadOrderModal.classList.remove("hidden");
  el.loadOrderModal.setAttribute("aria-hidden", "false");
  refreshLoadOrderList();
  el.loadOrderSearch?.focus();
}

function closeLoadOrderModal() {
  if (!el.loadOrderModal || el.loadOrderModal.classList.contains("hidden")) return;
  el.loadOrderModal.classList.add("hidden");
  el.loadOrderModal.setAttribute("aria-hidden", "true");
  loadOrderReturnFocus?.focus?.();
  loadOrderReturnFocus = null;
}






let technicalToolsRenderKey = null;
let technicalCompareItems = null;
function renderTechnicalTools() {
  const key = [state.technicalResults, [...state.technicalSelected].join("\n"),
    state.items, state.packageCompare, state.dependenciesAnalysis, state.language];
  if (sameRenderKey(technicalToolsRenderKey, key)) return;
  technicalToolsRenderKey = key;
  el.toolsTechResults.innerHTML = "";
  for (const hit of state.technicalResults || []) {
    const row = toolListItem(hit.relativePath,
      hit.tgi || hit.fileSha256,
      state.technicalSelected.has(hit.packagePath) ? "selected" : "");
    row.addEventListener("click", () => {
      if (state.technicalSelected.has(hit.packagePath)) state.technicalSelected.delete(hit.packagePath);
      else state.technicalSelected.add(hit.packagePath);
      renderTechnicalTools();
    });
    el.toolsTechResults.appendChild(row);
  }

  if (technicalCompareItems !== state.items) {
    technicalCompareItems = state.items;
    const currentLeft = el.toolsCompareLeft.value;
    const currentRight = el.toolsCompareRight.value;
    for (const select of [el.toolsCompareLeft, el.toolsCompareRight]) {
      select.innerHTML = "";
      for (const item of state.items || []) {
        const option = document.createElement("option");
        option.value = item.path; option.textContent = item.relativePath || item.name;
        select.appendChild(option);
      }
    }
    if ([...el.toolsCompareLeft.options].some((o) => o.value === currentLeft)) el.toolsCompareLeft.value = currentLeft;
    if ([...el.toolsCompareRight.options].some((o) => o.value === currentRight)) el.toolsCompareRight.value = currentRight;
  }

  el.toolsPackageCompare.innerHTML = "";
  if (state.packageCompare) {
    const result = state.packageCompare;
    el.toolsPackageCompare.appendChild(toolListItem(
      `${result.identicalResources} identical · ${result.changedResources} changed`,
      `only left ${result.onlyLeft} · only right ${result.onlyRight}`
    ));
    for (const resource of (result.resources || []).slice(0, 500)) {
      const row = document.createElement("div");
      row.className = `package-compare-row compare-${resource.relation}`;
      const tgi = document.createElement("code");
      tgi.textContent = resource.tgi;
      const relation = document.createElement("strong");
      relation.textContent = resource.relation;
      const left = document.createElement("code");
      left.textContent = resource.leftPayload || "—";
      left.title = resource.leftPayload || "";
      const right = document.createElement("code");
      right.textContent = resource.rightPayload || "—";
      right.title = resource.rightPayload || "";
      row.append(tgi, relation, left, right);
      el.toolsPackageCompare.appendChild(row);
    }
  }

  el.toolsDependencyResults.innerHTML = "";
  if (state.dependenciesAnalysis) {
    const dependencyNotes = [t("dependenciesConservative")];
    if (state.dependenciesAnalysis.skippedLargeReferenceResources > 0) {
      dependencyNotes.push(
        `${t("dependencySkippedLarge")}: ${state.dependenciesAnalysis.skippedLargeReferenceResources}`
      );
    }
    if (state.dependenciesAnalysis.truncated) dependencyNotes.push(t("dependencyTruncated"));
    const summary = toolListItem(
      `${state.dependenciesAnalysis.findings?.length || 0} potential dependencies`,
      dependencyNotes.join(" · ")
    );
    el.toolsDependencyResults.appendChild(summary);
    for (const finding of (state.dependenciesAnalysis.findings || []).slice(0, 1000)) {
      const row = toolListItem(
        `${finding.sourceRelativePath} → ${finding.targetRelativePath}`,
        `${finding.sourceResource} → ${finding.targetResource} · ${finding.evidence}`
      );
      el.toolsDependencyResults.appendChild(row);
    }
  }
}

function confirmDeleteRestoreHistory(item) {
  if (
    !item?.path ||
    workspaceReadOnly() ||
    state.restoreBusy ||
    state.executing ||
    state.structureBusy ||
    state.toolsBusy ||
    state.quarantineBusy ||
    RESTORE_DELETE_BLOCKED.includes(item.status)
  ) return;
  state.pendingRestoreHistoryItem = item;
  state.pendingAction = "delete_restore_history_record";
  el.confirmTitle.textContent = t("confirmDeleteRestoreRecordTitle");
  el.confirmMessage.textContent =
    `${item.fileName || ""}\n${t("confirmDeleteRestoreRecordMessage")}`;
  el.confirmActionBtn.textContent = t("deleteHistoryRecord");
  el.confirmModal.classList.remove("hidden");
  el.confirmModal.setAttribute("aria-hidden", "false");
}

async function deleteRestoreHistoryRecord(item) {
  if (!state.folder || !item?.path || workspaceReadOnly() || state.restoreBusy) return;
  state.restoreBusy = true;
  state.restoreError = "";
  state.restoreNotice = "";
  render();
  try {
    await invoke("delete_restore_history_record", {
      folder: state.folder,
      path: item.path,
    });
    if (state.restoreManifest === item.path) {
      state.restoreManifest = "";
      state.restorePlan = null;
      state.restorePreviewOpen = false;
    }
    state.restoreError = "";
    state.restoreNotice = t("historyRecordDeleted");
    await refreshRestoreHistories();
  } catch (error) {
    state.restoreError = String(error);
  } finally {
    state.restoreBusy = false;
    render();
  }
}

function confirmDeleteQuarantineHistory(item) {
  if (
    !item?.destination ||
    workspaceReadOnly() ||
    state.toolsBusy ||
    state.restoreBusy ||
    state.quarantineBusy ||
    state.executing ||
    QUARANTINE_RECOVERABLE.includes(item.status)
  ) return;
  state.pendingQuarantineItem = item;
  state.pendingAction = "delete_quarantine_history_record";
  el.confirmTitle.textContent = t("confirmDeleteQuarantineRecordTitle");
  el.confirmMessage.textContent =
    `${item.title || ""}\n${t("confirmDeleteQuarantineRecordMessage")}`;
  el.confirmActionBtn.textContent = t("deleteHistoryRecord");
  el.confirmModal.classList.remove("hidden");
  el.confirmModal.setAttribute("aria-hidden", "false");
}

async function deleteQuarantineHistoryRecord(item) {
  if (!state.folder || !item?.destination || workspaceReadOnly() || state.toolsBusy) return;
  state.toolsBusy = true;
  state.restoreError = "";
  state.restoreNotice = "";
  render();
  try {
    await invoke("delete_quarantine_history_record", {
      folder: state.folder,
      manifestPath: item.destination,
    });
    state.restoreNotice = t("historyRecordDeleted");
    await refreshRestoreHistories();
  } catch (error) {
    state.restoreError = String(error);
  } finally {
    state.toolsBusy = false;
    render();
  }
}

// Asks before putting quarantined packages back or finishing an interrupted move.
function confirmQuarantineHistory(kind, item) {
  if (!item?.destination || workspaceReadOnly() || state.toolsBusy) return;
  state.pendingQuarantineItem = item;
  state.pendingAction = kind === "recover" ? "recover_quarantine" : "restore_quarantine";
  el.confirmTitle.textContent = kind === "recover" ? t("confirmRecoverTitle") : t("confirmRestoreQuarantineTitle");
  el.confirmMessage.textContent = kind === "recover" ? t("confirmRecoverMessage") : t("confirmRestoreQuarantineMessage");
  el.confirmActionBtn.textContent = kind === "recover" ? t("recoverQuarantine") : t("restoreQuarantine");
  el.confirmModal.classList.remove("hidden");
  el.confirmModal.setAttribute("aria-hidden", "false");
}

async function restoreQuarantineFromHistory(item) {
  if (!state.folder || !item?.destination || workspaceReadOnly() || state.toolsBusy) return;
  state.toolsBusy = true;
  state.restoreError = "";
  state.restoreNotice = "";
  render();
  try {
    const result = await invoke("restore_quarantine", {
      folder: state.folder,
      manifestPath: item.destination,
    });
    state.restoreNotice = `${t("quarantineRestored")}: ${result.moved}`;
    state.duplicatesAnalysis = null;
    state.quarantinePlan = null;
    state.quarantineSelected.clear();
    await Promise.all([refreshRestoreHistories(), refreshCacheInfo()]);
    state.toolsBusy = false;
    await scanFolder(false, true);
  } catch (error) {
    state.restoreError = String(error);
  } finally {
    state.toolsBusy = false;
    render();
  }
}

async function recoverQuarantineFromHistory(item) {
  if (!state.folder || !item?.destination || workspaceReadOnly() || state.toolsBusy) return;
  state.toolsBusy = true;
  state.restoreError = "";
  state.restoreNotice = "";
  render();
  try {
    const result = await invoke("recover_quarantine", {
      folder: state.folder,
      manifestPath: item.destination,
    });
    state.restoreNotice = `${t("quarantineRecovered")}: ${result.status} · ${result.moved}`;
    state.duplicatesAnalysis = null;
    state.quarantinePlan = null;
    state.quarantineSelected.clear();
    state.toolsBusy = false;
    await Promise.all([refreshRestoreHistories(), refreshCacheInfo()]);
    await scanFolder(false, true);
  } catch (error) {
    state.restoreError = String(error);
  } finally {
    state.toolsBusy = false;
    render();
  }
}



async function refreshOperationHistory() {
  if (!state.folder) return;
  try { state.operationHistory = await invoke("get_operation_history", { folder: state.folder }); }
  catch (error) { state.toolsError = String(error); }
  renderTools();
  renderQuarantineHistory();
}

async function loadProtectedDirectories() {
  if (!state.folder) {
    state.protectedDirectories = [];
    return;
  }
  try {
    state.protectedDirectories = await invoke("list_structure_directories", {
      folder: state.folder,
    });
  } catch (_) {
    state.protectedDirectories = [];
  }
}

let toolsContextKey = null;
async function refreshToolsContext() {
  if (!state.folder) return;
  const key = [state.folder, state.items, state.structureListing];
  if (state.workspaceStore && sameRenderKey(toolsContextKey, key)) return;
  toolsContextKey = key;
  await Promise.all([
    loadWorkspaceTools(),
    loadProtectedDirectories(),
    refreshOperationHistory(),
  ]);
  renderTools();
}

async function toggleReadOnly() {
  if (!state.folder) return;
  state.toolsBusy = true;
  try {
    state.workspaceStore = await invoke("set_read_only", {
      folder: state.folder,
      readOnly: el.toolsReadOnly.checked,
    });
    state.toolsNotice = el.toolsReadOnly.checked ? t("readOnlyEnabled") : t("readOnlyDisabled");
  } catch (error) { state.toolsError = String(error); }
  finally { state.toolsBusy = false; render(); }
}


async function saveActiveProfile() {
  const profile = activeWorkspaceProfile();
  if (!profile) return;
  profile.destinationPrefix = el.toolsProfilePrefix.value.trim();
  await persistWorkspaceStore();
}

async function addProtectedFolder(rawValue) {
  const profile = activeWorkspaceProfile();
  const value = String(rawValue || "").trim().replaceAll("/", "\\").replace(/^\\+|\\+$/g, "");
  if (!profile || !value) return;
  if (!(profile.protectedFolders || []).some((folder) => folder.toLowerCase() === value.toLowerCase())) {
    profile.protectedFolders.push(value);
  }
  await persistWorkspaceStore();
}

// Picks a folder inside the Mods folder and fills in its path relative to it.
async function chooseProtectedFolder() {
  if (!state.folder) return;
  const selected = await open({ directory: true, multiple: false, defaultPath: state.folder, title: t("protectedFolders") });
  if (!selected || Array.isArray(selected)) return;
  const root = state.folder.replaceAll("/", "\\").replace(/\\+$/, "");
  const chosen = String(selected).replaceAll("/", "\\").replace(/\\+$/, "");
  if (!chosen.toLowerCase().startsWith(`${root.toLowerCase()}\\`)) {
    state.toolsError = t("protectedOutsideRoot");
    renderTools();
    return;
  }
  await addProtectedFolder(chosen.slice(root.length + 1));
}

async function addCustomRule() {
  const profile = activeWorkspaceProfile();
  if (!profile) return;
  const { destination, error } =
    validatedRuleDestination(el.ruleDestination, ruleDestinationMode);
  if (error) {
    updateRuleDestinationUI();
    el.ruleDestination.focus();
    return;
  }
  const criteria = ruleCriteriaFromForm();
  if (!Object.values(criteria).some(Boolean)
    && !window.confirm(t("ruleCatchAllConfirm"))) return;

  const editing = profile.rules.find((rule) => rule.id === state.editingRuleId);
  if (editing) {
    editing.name = el.ruleName.value.trim() || editing.name;
    Object.assign(editing, criteria, { destination });
  } else {
    profile.rules.push({
      id: `rule-${Date.now()}`,
      name: el.ruleName.value.trim() || `Rule ${profile.rules.length + 1}`,
      enabled: true,
      ...criteria,
      destination,
    });
  }
  clearRuleForm();
  await persistWorkspaceStore();
}

async function analyzeHealth() {
  if (!state.folder || toolsOperationLocked()) return;
  state.toolsBusy = true; state.healthBusy = true; state.toolsError = "";
  renderBusyModal();
  try {
    state.healthReport = await invoke("analyze_mods_health", { folder: state.folder });
  } catch (error) { state.dashboardNotice = String(error); }
  finally {
    state.toolsBusy = false; state.healthBusy = false;
    renderBusyModal();
    if (state.tab === "dashboard") renderDashboard();
  }
}











async function runTechnicalSearch() {
  if (!state.folder || !el.toolsTechQuery.value.trim() || toolsOperationLocked()) return;
  state.toolsBusy = true; renderTools();
  try {
    state.technicalResults = await invoke("technical_search", {
      folder: state.folder, query: el.toolsTechQuery.value,
    });
    state.technicalSelected.clear();
  } catch (error) { state.toolsError = String(error); }
  finally { state.toolsBusy = false; renderTools(); }
}

function technicalExportContent(format) {
  let selected = state.technicalSelected.size
    ? state.technicalResults.filter((hit) => state.technicalSelected.has(hit.packagePath))
    : state.technicalResults;
  if (!selected.length && state.selectedForPlan.size) {
    selected = state.items
      .filter((item) => state.selectedForPlan.has(item.id))
      .map((item) => ({
        packagePath: item.path,
        relativePath: item.relativePath,
        fileSha256: "",
        tgi: "",
        payloadSha256: "",
      }));
  }
  if (format === "json") return JSON.stringify(selected, null, 2);
  if (format === "csv") {
    const esc = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
    return [
      ["package","relative_path","file_sha256","tgi","payload_sha256"].join(","),
      ...selected.map((hit) => [hit.packagePath,hit.relativePath,hit.fileSha256,hit.tgi,hit.payloadSha256].map(esc).join(",")),
    ].join("\n");
  }
  return selected.map((hit) => [hit.relativePath, hit.tgi || "", hit.fileSha256].filter(Boolean).join(" | ")).join("\n");
}

async function exportTechnicalSelection(format) {
  if (!state.folder || (!state.technicalResults.length && !state.selectedForPlan.size)) return;
  try {
    const result = await invoke("save_selection_export", {
      folder: state.folder, format, content: technicalExportContent(format),
    });
    state.toolsNotice = `${t("exportSaved")}: ${result.path}`;
  } catch (error) { state.toolsError = String(error); }
  renderTools();
}

async function comparePackagesTool() {
  const leftPath = el.toolsCompareLeft.value;
  const rightPath = el.toolsCompareRight.value;
  if (!leftPath || !rightPath || leftPath === rightPath || toolsOperationLocked()) return;
  state.toolsBusy = true; renderTools();
  try {
    state.packageCompare = await invoke("compare_packages", {
      folder: state.folder, leftPath, rightPath,
    });
  } catch (error) { state.toolsError = String(error); }
  finally { state.toolsBusy = false; renderTools(); }
}

async function analyzeDependenciesTool() {
  if (!state.folder || toolsOperationLocked()) return;
  state.toolsBusy = true; renderTools();
  try {
    state.dependenciesAnalysis = await invoke("analyze_dependencies", { folder: state.folder });
  } catch (error) { state.toolsError = String(error); }
  finally { state.toolsBusy = false; renderTools(); }
}

async function undoManualOperation() {
  if (!state.folder || workspaceReadOnly() || structureLocked()) return;
  state.structureBusy = true; renderStructure();
  try {
    const result = await invoke("undo_last_manual_operation", { folder: state.folder });
    state.structureNotice = `${t("undoLast")}: ${result.destinationRelativePath || ""}`;
    invalidateAnalysesAfterStructureChange();
    await Promise.all([
      refreshManualOperations(), refreshOperationHistory(), refreshCacheInfo(),
      refreshConflictDecisions(),
    ]);
    state.structureBusy = false;
    await loadStructure(state.structureCurrent || "");
  } catch (error) {
    state.structureError = String(error);
  } finally {
    state.structureBusy = false; render();
  }
}

function toolsRow(text, title) {
  const row = document.createElement("div");
  row.className = "tools-row";
  row.textContent = text;
  row.title = title || text;
  return row;
}
function renderSnapshotDiff() {
  if (!el.snapshotDiff) return;
  el.snapshotDiff.innerHTML = "";
  const diff = state.snapshotDiff;
  if (!diff) return;
  const groups = [
    [t("addedFiles"), (diff.added || []).map((e) => e.relativePath)],
    [t("removedFiles"), (diff.removed || []).map((e) => e.relativePath)],
    [t("modifiedFiles"), (diff.modified || []).map((e) => e.relativePath)],
    [t("movedFiles"), (diff.moved || []).map((e) => `${e.oldPath} → ${e.newPath}`)],
  ];
  for (const [label, paths] of groups) {
    el.snapshotDiff.appendChild(toolsRow(`${label}: ${paths.length}`));
    for (const path of paths.slice(0, 200)) el.snapshotDiff.appendChild(toolsRow(`  ${path}`));
  }
}
function renderSnapshots() {
  if (!el.snapshotList) return;
  el.snapshotList.innerHTML = "";
  if (!state.snapshots.length) {
    el.snapshotList.appendChild(toolsRow(t("noSnapshots")));
  }
  for (const snap of state.snapshots) {
    const row = document.createElement("div");
    row.className = "tools-row";
    const label = document.createElement("span");
    label.textContent = `${snap.id} · ${snap.entries?.length ?? 0} ${t("packagesWord")}`;
    label.title = snap.createdAt || snap.id;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "secondary-btn";
    btn.textContent = t("snapshotCompare");
    btn.addEventListener("click", () => compareSnapshot(snap.id));
    row.append(label, btn);
    el.snapshotList.appendChild(row);
  }
  renderSnapshotDiff();
}
function renderMeshAnalyzer() {
  if (!el.meshList) return;
  el.meshList.innerHTML = "";
  const analysis = state.meshAnalysis;
  if (el.meshSort) el.meshSort.value = state.meshSort;
  if (!analysis) {
    if (el.meshSummary) el.meshSummary.textContent = "";
    el.meshList.appendChild(toolsRow(t("meshNoResults")));
    return;
  }
  if (el.meshSummary) {
    el.meshSummary.textContent = t("meshSummary")
      .replace("{withMeshes}", analysis.packagesWithMeshes ?? 0)
      .replace("{scanned}", analysis.packagesScanned ?? 0)
      .replace("{heavy}", analysis.heavyWithoutLowLod ?? 0);
  }
  const entries = [...(analysis.entries || [])];
  if (state.meshSort === "name") {
    entries.sort((a, b) => String(a.relativePath).localeCompare(String(b.relativePath)));
  } else {
    entries.sort((a, b) => (b.mesh?.weightTriangles ?? -1) - (a.mesh?.weightTriangles ?? -1));
  }
  const fmt = (value) => value == null ? "—" : Number(value).toLocaleString();
  for (const entry of entries) {
    const mesh = entry.mesh || {};
    const lods = (mesh.lods || [])
      .map((lod) => `${lod.lod}: ${fmt(lod.triangles)} ${t("meshTriangles").toLowerCase()} / ${fmt(lod.vertices)} ${t("meshVertices").toLowerCase()}`)
      .join(" · ");
    const details = [
      lods,
      `${t("meshMorphs")}: ${mesh.morphCount ?? 0}`,
      `${t("meshBones")}: ${fmt(mesh.boneCount)}`,
      `${t("meshUvChannels")}: ${fmt(mesh.uvChannels)}`,
      mesh.heavyWithoutLowLod ? `⚠ ${t("meshHeavyNoLowLod")}` : "",
    ].filter(Boolean).join(" · ");
    const row = toolsRow(
      `${entry.name} — ${fmt(mesh.weightTriangles)} ${t("meshTriangles").toLowerCase()} · ${details}`,
      `${entry.relativePath}\n${details}`,
    );
    if (mesh.heavyWithoutLowLod) row.classList.add("mesh-heavy");
    el.meshList.appendChild(row);
  }
}
async function analyzeMeshesTool() {
  if (!state.folder || state.toolsBusy) return;
  state.toolsBusy = true; state.toolsError = ""; renderTools();
  try {
    state.meshAnalysis = await invoke("analyze_meshes", { folder: state.folder });
  } catch (error) { state.toolsError = String(error); }
  state.toolsBusy = false; renderTools();
}
async function refreshSnapshots() {
  if (!state.folder) return;
  try {
    state.snapshots = await invoke("list_snapshots", { folder: state.folder });
  } catch (error) { state.toolsError = String(error); }
  renderTools();
}
async function createSnapshot() {
  if (!state.folder || state.toolsBusy) return;
  state.toolsBusy = true; state.toolsError = ""; renderTools();
  try {
    await invoke("create_snapshot", { folder: state.folder });
    state.toolsNotice = t("snapshotCreated");
    state.snapshots = await invoke("list_snapshots", { folder: state.folder });
  } catch (error) { state.toolsError = String(error); }
  state.toolsBusy = false; renderTools();
}
async function compareSnapshot(snapshotId) {
  if (!state.folder || state.toolsBusy) return;
  state.toolsBusy = true; state.toolsError = ""; renderTools();
  try {
    state.snapshotDiff = await invoke("compare_snapshot_to_current",
      { folder: state.folder, snapshotId });
  } catch (error) { state.toolsError = String(error); }
  state.toolsBusy = false; renderTools();
}
async function compareModsRoots() {
  if (!state.folder || state.toolsBusy) return;
  const selected = await open({ directory: true, multiple: false,
    title: t("compareFolders") });
  if (!selected || Array.isArray(selected)) return;
  state.toolsBusy = true; state.toolsError = ""; renderTools();
  try {
    state.snapshotDiff = await invoke("compare_mods_roots",
      { leftFolder: state.folder, rightFolder: selected });
  } catch (error) { state.toolsError = String(error); }
  state.toolsBusy = false; renderTools();
}
function renderInbox() {
  if (!el.inboxList) return;
  if (el.inboxSource) {
    el.inboxSource.textContent = state.inboxFolder
      ? `${t("inboxSource")}: ${state.inboxFolder}` : t("noInbox");
    el.inboxSource.title = el.inboxSource.textContent;
  }
  el.inboxList.innerHTML = "";
  for (const item of state.inboxItems) {
    const row = document.createElement("label");
    row.className = "tools-row";
    const check = document.createElement("input");
    check.type = "checkbox";
    check.checked = state.inboxSelected.has(item.path);
    check.addEventListener("change", () => {
      if (check.checked) state.inboxSelected.add(item.path);
      else state.inboxSelected.delete(item.path);
      state.inboxPlan = null; renderInbox();
    });
    const label = document.createElement("span");
    label.textContent = `${item.relativePath} · ${statusLabel(item.status)}`;
    label.title = item.path;
    row.append(check, label);
    el.inboxList.appendChild(row);
  }
  if (el.inboxPlan) {
    el.inboxPlan.innerHTML = "";
    const plan = state.inboxPlan;
    if (plan) {
      el.inboxPlan.appendChild(toolsRow(
        `${t("importReady")}: ${plan.ready} · ${plan.destinationRoot}`));
      for (const item of plan.items) {
        const note = item.note === "duplicate" ? ` · ${t("duplicateInMods")}`
          : item.note === "conflict" ? ` · ${t("conflictInMods")}` : "";
        el.inboxPlan.appendChild(toolsRow(
          `${item.relativePath} · ${item.status}${note} → ${item.destinationPath}`));
      }
    }
  }
}
async function chooseInboxFolder() {
  const selected = await open({ directory: true, multiple: false,
    title: t("chooseInbox") });
  if (!selected || Array.isArray(selected)) return;
  state.inboxFolder = selected;
  state.inboxItems = []; state.inboxSelected.clear(); state.inboxPlan = null;
  renderTools();
}
async function analyzeInbox() {
  if (!state.inboxFolder || state.toolsBusy) return;
  state.toolsBusy = true; state.toolsError = ""; renderTools();
  try {
    const result = await invoke("scan_inbox",
      { sourceFolder: state.inboxFolder, language: state.language });
    state.inboxItems = result.items || [];
    state.inboxSelected = new Set(state.inboxItems
      .filter((item) => item.status !== "invalid").map((item) => item.path));
    state.inboxPlan = null;
  } catch (error) { state.toolsError = String(error); }
  state.toolsBusy = false; renderTools();
}
async function previewInboxImport() {
  if (!state.folder || !state.inboxFolder || state.toolsBusy) return;
  state.toolsBusy = true; state.toolsError = ""; renderTools();
  try {
    state.inboxPlan = await invoke("build_inbox_import_plan", {
      folder: state.folder, sourceFolder: state.inboxFolder,
      selectedPaths: [...state.inboxSelected],
    });
  } catch (error) { state.toolsError = String(error); }
  state.toolsBusy = false; renderTools();
}
async function executeInboxImport() {
  if (!state.folder || !state.inboxFolder || state.toolsBusy) return;
  if (!state.inboxPlan) await previewInboxImport();
  if (!state.inboxPlan?.canExecute) return;
  state.toolsBusy = true; state.toolsError = ""; renderTools();
  try {
    const result = await invoke("execute_inbox_import", {
      folder: state.folder, sourceFolder: state.inboxFolder,
      selectedPaths: [...state.inboxSelected],
    });
    state.toolsNotice = t("importDone").replace("{count}", String(result.imported));
    state.inboxPlan = null;
  } catch (error) { state.toolsError = String(error); }
  state.toolsBusy = false; renderTools();
}
async function savePackageTags(item, tags) {
  if (!state.folder) return;
  try {
    state.workspaceStore = await invoke("set_package_metadata", {
      folder: state.folder, packagePath: item.path, tags,
    });
    previewRenderKey = null;
    renderPreview();
  } catch (error) {
    state.toolsError = String(error);
  }
}
function buildTagsEditor(item) {
  const wrap = document.createElement("div");
  wrap.className = "preview-tags-editor";
  const title = document.createElement("strong");
  title.textContent = t("tags");
  wrap.appendChild(title);
  const tags = metadataForItem(item)?.tags || [];
  const chips = document.createElement("div");
  chips.className = "preview-why-chips";
  for (const tag of tags) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "preview-why-chip";
    chip.textContent = `${tag} ×`;
    chip.title = `${t("removeTag")}: ${tag}`;
    chip.disabled = workspaceReadOnly();
    chip.addEventListener("click", () =>
      savePackageTags(item, tags.filter((value) => value !== tag)));
    chips.appendChild(chip);
  }
  wrap.appendChild(chips);
  const row = document.createElement("div");
  row.className = "tool-inline";
  const input = document.createElement("input");
  input.className = "text-input";
  input.type = "text";
  input.placeholder = t("tagPlaceholder");
  input.disabled = workspaceReadOnly();
  const add = document.createElement("button");
  add.type = "button";
  add.className = "secondary-btn";
  add.textContent = t("addTag");
  add.disabled = workspaceReadOnly();
  const submit = () => {
    const value = input.value.trim();
    if (value) savePackageTags(item, [...tags, value]);
  };
  add.addEventListener("click", submit);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") submit();
  });
  row.append(input, add);
  wrap.appendChild(row);
  return wrap;
}

function renderTools() {
  if (!el.toolsState) return;
  if (!["profiles", "technical", "converter", "compress", "snapshots", "inbox", "techsearch", "mesh"].includes(state.toolsTab)) state.toolsTab = "profiles";
  for (const button of el.toolsSubtabs) {
    const active = button.dataset.toolsTab === state.toolsTab;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
  }
  if (el.toolsPanelHelp) { el.toolsPanelHelp.textContent = t(`toolsHelp_${state.toolsTab}`); el.toolsPanelHelp.title = el.toolsPanelHelp.textContent; }
  for (const panel of el.toolsPanels) {
    panel.classList.toggle("hidden", panel.id !== `tools-${state.toolsTab}`);
  }

  renderSnapshots();
  renderInbox();
  renderMeshAnalyzer();
  if (state.toolsBusy) {
    el.toolsState.textContent = t("scanning");
    el.toolsState.className = "scan-state busy";
  } else if (state.toolsError) {
    el.toolsState.textContent = state.toolsError;
    el.toolsState.className = "scan-state error";
  } else if (state.toolsNotice) {
    el.toolsState.textContent = state.toolsNotice;
    el.toolsState.className = "scan-state success";
  } else {
    el.toolsState.textContent = "";
    el.toolsState.className = "scan-state";
  }

  // Only the visible Tools subpanel is rendered. Health belongs to Cleanup
  // and is rendered there; the cache card lives in Organization.
  if (state.toolsTab === "profiles") {
    renderProfileTools();
    renderCachePanel();
  } else if (state.toolsTab === "technical") {
    renderTechnicalTools();
  }
}

function renderTabs() {
  for (const button of el.tabs) {
    const active = button.dataset.tab === state.tab;
    button.classList.toggle("active", active);
    button.disabled = false;
    button.setAttribute("aria-selected", String(active));
  }
  for (const page of el.pages) {
    page.classList.toggle("hidden", page.id !== `page-${state.tab}`);
  }
}

let metadataIndexCache = { store: null, byPath: new Map() };

function metadataByPath() {
  if (metadataIndexCache.store !== state.workspaceStore) {
    const byPath = new Map();
    for (const meta of Object.values(state.workspaceStore?.packageMetadata || {})) {
      const key = String(meta.lastPath || "").replaceAll("/", "\\").toLowerCase();
      if (key && !byPath.has(key)) byPath.set(key, meta);
    }
    metadataIndexCache = { store: state.workspaceStore, byPath };
  }
  return metadataIndexCache.byPath;
}

function metadataForItem(item) {
  if (!item || !state.workspaceStore?.packageMetadata) return null;
  const details = state.technicalDetails[item.path];
  if (details?.fileSha256 && state.workspaceStore.packageMetadata[details.fileSha256]) {
    return state.workspaceStore.packageMetadata[details.fileSha256];
  }
  const target = String(item.relativePath || "").replaceAll("/", "\\").toLowerCase();
  return metadataByPath().get(target) || null;
}

function metadataSearchText(meta) {
  if (!meta) return "";
  return [...(meta.tags || [])].filter(Boolean).join("\n").toLocaleLowerCase();
}

function visibleItems() {
  const search = state.search.trim().toLocaleLowerCase();
  if (
    managerVisibleMemo.items === state.items &&
    managerVisibleMemo.status === state.status &&
    managerVisibleMemo.search === search &&
    managerVisibleMemo.workspaceStore === state.workspaceStore &&
    managerVisibleMemo.language === state.language &&
    managerVisibleMemo.technicalDetails === state.technicalDetails &&
    managerVisibleMemo.technicalDetailsVersion === state.technicalDetailsVersion
  ) {
    return managerVisibleMemo.result;
  }

  const result = state.items.filter((item) => {
    if (state.status === "pending" && item.alreadyOrganized) return false;
    if (state.status === "needs_categorization" && !needsCategorization(item)) return false;
    if (state.status === "already_organized" && !item.alreadyOrganized) return false;
    if (!["all", "pending", "needs_categorization", "already_organized"].includes(state.status)
      && item.status !== state.status) return false;
    return itemMatchesManagerSearch(item, search);
  });

  managerVisibleMemo.items = state.items;
  managerVisibleMemo.status = state.status;
  managerVisibleMemo.search = search;
  managerVisibleMemo.workspaceStore = state.workspaceStore;
  managerVisibleMemo.language = state.language;
  managerVisibleMemo.technicalDetails = state.technicalDetails;
  managerVisibleMemo.technicalDetailsVersion = state.technicalDetailsVersion;
  managerVisibleMemo.result = result;
  return result;
}

function renderSelectionSummary() {
  const eligible = state.selectedForPlan.size;
  const manual = state.selectedForCategorization.size;
  el.selectionSummary.textContent = manualPrimaryView()
    ? `${manual} ${t("selectedManual")}`
      + (eligible ? ` · ${eligible} ${t("selectedEligible")}` : "")
    : `${eligible} ${t("selectedEligible")}`
      + (manual ? ` · ${manual} ${t("selectedManual")}` : "");
  el.planBtn.disabled =
    eligible === 0 || analysisReadsBusy() ||
    state.planning || state.executing || state.structureBusy;
  renderCategorizationBar();
}

function appendMeta(container, label, value) {
  if (value == null || value === "" || (Array.isArray(value) && !value.length)) return;

  const row = document.createElement("div");
  row.className = "meta-row";
  const dt = document.createElement("span");
  dt.className = "meta-label";
  dt.textContent = label;
  const dd = document.createElement("strong");
  dd.textContent = Array.isArray(value) ? value.join(", ") : String(value);
  row.append(dt, dd);
  container.appendChild(row);
}

async function loadPackagePreview(item) {
  if (!item || !state.folder || state.packagePreviewLoading[item.path]) return;
  state.packagePreviewLoading[item.path] = true;
  delete state.packagePreviewErrors[item.path];
  renderPreview();
  try {
    state.packagePreviews[item.path] = await invoke("get_package_preview", {
      folder: state.folder,
      packagePath: item.path,
    });
  } catch (error) {
    state.packagePreviewErrors[item.path] = String(error);
  } finally {
    delete state.packagePreviewLoading[item.path];
    renderPreview();
  }
}

let manualClassificationIndexCache = { store: null, byPath: new Map() };
function manualClassificationForItem(item) {
  if (manualClassificationIndexCache.store !== state.workspaceStore) {
    const byPath = new Map();
    for (const entry of Object.values(state.workspaceStore?.manualClassifications || {})) {
      const key = String(entry.lastPath || "").replaceAll("/", "\\").toLowerCase();
      if (key && !byPath.has(key)) byPath.set(key, entry);
    }
    manualClassificationIndexCache = { store: state.workspaceStore, byPath };
  }
  const target = String(item?.relativePath || "").replaceAll("/", "\\").toLowerCase();
  return manualClassificationIndexCache.byPath.get(target) || null;
}

let categorizationReturnFocus = null;
let categorizationDestinationChoices = [];
let categorizationActiveChoice = -1;
let categorizationPlan = null;
let categorizationPlanDestination = "";
let categorizationDestinationMode = "existing";
const categorizationDestinationPicker = createDestinationPicker({
  input: el.categorizationDestination,
  tree: el.categorizationDestinationList,
  alwaysVisible: true,
  onChange: () => updateCategorizationPicker(),
});

function categorizationSuggestions(items) {
  const suggestions = [];
  const seen = new Set();
  const add = (value, stripPrefix = false) => {
    let destination = destinationWithoutPackages(value);
    if (stripPrefix) destination = stripDestinationPrefix(destination);
    const key = destination.toLowerCase();
    if (destination && !seen.has(key)) {
      seen.add(key);
      suggestions.push(destination);
    }
  };
  for (const item of items) {
    for (const candidate of item.candidateDestinations || []) add(candidate);
    for (const classification of item.classifications || []) {
      add((classification.folderParts || []).join("\\"));
      for (const candidate of classification.candidateFolderParts || []) {
        add(candidate.join("\\"));
      }
    }
    add(item.destinationPath, true);
    add([item.category, item.subCategory].filter(Boolean).join("\\"));
    add(manualClassificationForItem(item)?.destination);
  }
  return suggestions.slice(0, 12);
}

function collectCategorizationDestinations(items) {
  const choices = new Map();
  const add = (value, stripPrefix = false) => {
    let destination = destinationWithoutPackages(value);
    if (stripPrefix) destination = stripDestinationPrefix(destination);
    if (destination) choices.set(destination.toLowerCase(), destination);
  };
  for (const suggestion of categorizationSuggestions(items)) add(suggestion);
  for (const item of state.items || []) {
    if (item.status === "classified" && item.destinationPath) add(item.destinationPath, true);
    for (const candidate of item.candidateDestinations || []) add(candidate);
    add([item.category, item.subCategory].filter(Boolean).join("\\"));
    const relative = String(item.relativePath || "").replaceAll("/", "\\");
    const parts = relative.split("\\").filter(Boolean);
    if (parts[0]?.toLowerCase() === "packages") parts.shift();
    parts.pop();
    for (let depth = 1; depth <= parts.length; depth += 1) {
      add(parts.slice(0, depth).join("\\"), true);
    }
  }
  for (const directory of state.protectedDirectories || []) {
    add(directory.relativePath, true);
  }
  for (const rule of activeWorkspaceProfile()?.rules || []) add(rule.destination);
  return destinationChoicesWithAncestors([...choices.values()]);
}

function categorizationDestinationExists(destination) {
  return !!destination && categorizationDestinationChoices
    .some((choice) => choice.toLowerCase() === destination.toLowerCase());
}

function validatedCategorizationDestination() {
  const raw = el.categorizationDestination?.value.trim() || "";
  if (!raw) return { destination: "", error: "" };
  const destination = normalizeManualDestination(raw);
  if (!destination) {
    return { destination: "", error: t("categorizationInvalidDestination") };
  }
  if (categorizationDestinationMode === "existing"
      && !categorizationDestinationExists(destination)) {
    return { destination: "", error: t("ruleDestinationChooseExisting") };
  }
  return { destination, error: "" };
}

function setCategorizationDestinationMode(mode, { focus = false } = {}) {
  categorizationDestinationMode = mode === "new" ? "new" : "existing";
  categorizationDestinationPicker?.setMode(categorizationDestinationMode);
  if (categorizationDestinationMode === "existing") {
    categorizationDestinationPicker?.syncSelection();
  }
  updateCategorizationPicker();
  if (focus) {
    el.categorizationDestination?.focus();
    el.categorizationDestination?.select();
  }
}

function renderCategorizationDestinationChoices() {
  if (!el.categorizationDestinationList) return;
  const creating = categorizationDestinationMode === "new";
  for (const [button, active] of [
    [el.categorizationDestinationExisting, !creating],
    [el.categorizationDestinationNew, creating],
  ]) {
    button?.classList.toggle("active", active);
    button?.setAttribute("aria-pressed", String(active));
    if (button) button.disabled = state.reviewBusy || state.planning || state.executing;
  }
  el.categorizationChoicesTitle?.classList.toggle("hidden", creating);
  el.categorizationCreateHint?.classList.toggle("hidden", !creating);
  if (el.categorizationCreateHint) {
    el.categorizationCreateHint.textContent = t("createNewFolderHint");
  }
  el.categorizationDestination.placeholder = creating
    ? t("ruleDestinationNewExample")
    : t("destinationSearch");
  el.categorizationDestination.setAttribute(
    "role", creating ? "textbox" : "combobox");
  if (creating) {
    el.categorizationDestination.removeAttribute("aria-autocomplete");
    el.categorizationDestination.removeAttribute("aria-haspopup");
    el.categorizationDestination.setAttribute("aria-expanded", "false");
  } else {
    el.categorizationDestination.setAttribute("aria-autocomplete", "list");
    el.categorizationDestination.setAttribute("aria-haspopup", "tree");
  }
  categorizationDestinationPicker?.setMode(categorizationDestinationMode);
  categorizationDestinationPicker?.setData(
    categorizationDestinationChoices, destinationCountPaths());
  categorizationDestinationPicker?.render();
  el.categorizationDestinationList.classList.toggle("hidden", creating);
  const { destination, error: destinationError } =
    validatedCategorizationDestination();
  el.categorizationDestination.setAttribute(
    "aria-invalid", String(!!destinationError));
  const ruleCovered = state.categorizationItems.some((item) => customRuleFor(item));
  const isNewFolder = destination && !categorizationDestinationExists(destination);
  el.categorizationFinalDestination.textContent = destination
    ? [
        t("finalDestination").replace("{destination}", manualDestinationPreview(destination)),
        isNewFolder
          ? t("newFolderWillBeCreated")
            .replace("{destination}", manualDestinationPreview(destination))
          : "",
        t("manualMoveProtected"),
      ].filter(Boolean).join(" ")
    : "";
  if (categorizationPlanDestination !== (destination || "")) {
    categorizationPlan = null;
    categorizationPlanDestination = "";
    el.categorizationConfirmSummary?.classList.add("hidden");
    el.categorizationConfirmBtn?.classList.add("hidden");
    el.categorizationApplyBtn?.classList.remove("hidden");
  }
  el.categorizationError.textContent = workspaceReadOnly()
    ? t("categorizationReadOnly")
    : ruleCovered
      ? t("categorizationRulePrecedence")
      : destinationError;
  el.categorizationApplyBtn.disabled =
    !destination || ruleCovered || workspaceReadOnly() || state.reviewBusy;
  if (el.categorizationConfirmBtn) {
    el.categorizationConfirmBtn.disabled =
      !categorizationPlan || workspaceReadOnly() || state.reviewBusy;
  }
  const hasManual = existingManualItems(state.categorizationItems).length > 0;
  el.categorizationClearBtn.classList.toggle("hidden", !hasManual);
  el.categorizationClearBtn.disabled = workspaceReadOnly() || state.reviewBusy;
}

function updateCategorizationPicker() {
  renderCategorizationDestinationChoices();
}

function openCategorizationModal(items) {
  const selected = [...new Map((items || []).filter(Boolean)
    .map((item) => [item.id, item])).values()];
  if (!selected.length || !el.categorizationModal) return;
  state.categorizationItems = selected;
  categorizationPlan = null;
  categorizationPlanDestination = "";
  el.categorizationConfirmSummary?.classList.add("hidden");
  el.categorizationConfirmBtn?.classList.add("hidden");
  el.categorizationApplyBtn?.classList.remove("hidden");
  categorizationReturnFocus = document.activeElement;
  categorizationDestinationChoices = collectCategorizationDestinations(selected);
  const suggestions = categorizationSuggestions(selected);
  el.categorizationSelectedSummary.textContent =
    `${selected.length} · ${selected.slice(0, 5).map((item) => item.name).join(", ")}`
    + (selected.length > 5 ? "…" : "");
  el.categorizationSuggestionsWrap.classList.toggle("hidden", !suggestions.length);
  el.categorizationSuggestions.replaceChildren(...suggestions.map((suggestion) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "categorization-suggestion-chip";
    chip.textContent = suggestion;
    chip.title = manualDestinationPreview(suggestion);
    chip.addEventListener("click", () => {
      categorizationDestinationMode = "existing";
      el.categorizationDestination.value = suggestion;
      categorizationDestinationPicker?.setMode("existing");
      categorizationDestinationPicker?.syncSelection();
      categorizationActiveChoice = -1;
      updateCategorizationPicker();
      el.categorizationDestination.focus();
    });
    return chip;
  }));
  const existing = selected.length === 1
    ? destinationWithoutPackages(manualClassificationForItem(selected[0])?.destination)
    : "";
  el.categorizationDestination.value = existing || suggestions[0] || "";
  categorizationDestinationMode = el.categorizationDestination.value
      && !categorizationDestinationExists(
        normalizeManualDestination(el.categorizationDestination.value))
    ? "new"
    : "existing";
  categorizationDestinationPicker?.setMode(categorizationDestinationMode);
  categorizationDestinationPicker?.syncSelection();
  categorizationActiveChoice = -1;
  el.categorizationModal.classList.remove("hidden");
  el.categorizationModal.setAttribute("aria-hidden", "false");
  updateCategorizationPicker();
  el.categorizationDestination.focus();
  el.categorizationDestination.select();
  if (!state.protectedDirectories?.length) {
    void loadProtectedDirectories().then(() => {
      if (!el.categorizationModal.classList.contains("hidden")) {
        categorizationDestinationChoices =
          collectCategorizationDestinations(state.categorizationItems);
        updateCategorizationPicker();
      }
    });
  }
}

function closeCategorizationModal() {
  if (!el.categorizationModal || el.categorizationModal.classList.contains("hidden")) return;
  el.categorizationModal.classList.add("hidden");
  el.categorizationModal.setAttribute("aria-hidden", "true");
  state.categorizationItems = [];
  categorizationPlan = null;
  categorizationPlanDestination = "";
  categorizationReturnFocus?.focus?.();
  categorizationReturnFocus = null;
}

function categorizationNextPath(items) {
  const pathSet = new Set(items.map((item) => item.path));
  const visibleQueue = visibleItems().filter(needsCategorization);
  const lastIndex = Math.max(-1, ...visibleQueue
    .map((item, index) => pathSet.has(item.path) ? index : -1));
  return visibleQueue.slice(lastIndex + 1)
    .find((item) => !pathSet.has(item.path))?.path
    || categorizationQueueItems().find((item) => !pathSet.has(item.path))?.path
    || "";
}

async function rescanAfterCategorization({ nextPath, scrollTop, focusPath }) {
  // A manual move only changes paths. Rescan the Organizer list, but do not
  // immediately rerun the full Duplicates + Conflicts pipeline: that made a
  // one-package move feel like the app had frozen. Those analyses are
  // marked not-run and can be reanalyzed from Cleanup when wanted.
  await scanFolder(true, true, { automaticAnalyses: false });
  const byPath = new Map((state.items || []).map((item) => [item.path, item]));
  const next = byPath.get(nextPath);
  const focus = byPath.get(focusPath);
  const focusItem = next && visibleItems().some((item) => item.id === next.id)
    ? next
    : focus;
  if (focusItem) state.selectedId = focusItem.id;
  render();
  if (el.packageList) el.packageList.scrollTop = scrollTop;
  renderManagerVirtualRows(visibleItems(), true);
  return byPath;
}

async function applyManualCategorization(items, destination) {
  // Clearing a saved manual categorization does not move files. Applying a
  // destination goes through reviewManualMove/confirmManualMove below.
  if (destination) return;
  if (!state.folder || !items?.length || state.reviewBusy || workspaceReadOnly()) return;
  const paths = items.map((item) => item.path);
  const nextPath = categorizationNextPath(items);
  const scrollTop = el.packageList?.scrollTop || 0;
  state.reviewBusy = true;
  state.planning = true;
  state.error = "";
  renderCategorizationBar();
  renderPreview();
  renderBusyModal();
  try {
    await nextPaint();
    const result = await invoke("set_manual_classifications", {
      folder: state.folder,
      packagePaths: paths,
      destination: "",
    });
    state.workspaceStore = result.store;
    state.plan = null;
    const succeeded = new Set(result.clearedPaths || []);
    const failures = result.failures || [];
    state.notice = t("categorizationCleared")
      .replace("{count}", String(succeeded.size));
    if (failures.length) {
      state.error = t("categorizationFailures")
        .replace("{count}", String(failures.length))
        .replace("{details}", failures.slice(0, 3)
          .map((failure) => `${failure.packagePath}: ${failure.error}`).join(" · "));
    }
    closeCategorizationModal();
    state.reviewBusy = false;
    state.planning = false;
    renderBusyModal();
    const byPath = await rescanAfterCategorization({
      nextPath,
      scrollTop,
      focusPath: [...succeeded][0] || "",
    });
    for (const path of succeeded) {
      const refreshed = byPath.get(path);
      if (refreshed && needsCategorization(refreshed)) {
        state.selectedForCategorization.add(refreshed.id);
      }
    }
    render();
  } catch (error) {
    state.error = String(error);
    if (el.categorizationError && !el.categorizationModal.classList.contains("hidden")) {
      el.categorizationError.textContent = state.error;
    }
  } finally {
    state.reviewBusy = false;
    state.planning = false;
    render();
  }
}

async function reviewManualMove() {
  const { destination, error: destinationError } =
    validatedCategorizationDestination();
  if (destinationError) {
    el.categorizationError.textContent = destinationError;
    updateCategorizationPicker();
    return;
  }
  if (!destination || !state.categorizationItems.length || state.reviewBusy
      || state.planning || state.executing || workspaceReadOnly()) return;
  state.reviewBusy = true;
  state.planning = true;
  el.categorizationError.textContent = "";
  updateCategorizationPicker();
  renderBusyModal();
  try {
    await nextPaint();
    const plan = await invoke("build_manual_organization_plan", {
      folder: state.folder,
      language: state.language,
      selectedPaths: state.categorizationItems.map((item) => item.path),
      destination,
    });
    categorizationPlan = plan;
    categorizationPlanDestination = destination;
    const stats = plan.stats || {};
    const collisions = (stats.duplicateSkipped || 0)
      + (stats.collisionSameContent || 0)
      + (stats.collisionDifferentContent || 0);
    const details = (plan.items || [])
      .filter((item) => !item.planStatus.startsWith("ready")
        && item.planStatus !== "already_organized")
      .slice(0, 5)
      .map((item) => `${item.name}: ${(item.warnings || []).join(" ")}`);
    el.categorizationConfirmSummary.textContent = [
      t("manualMoveConfirmSummary")
        .replace("{ready}", String(stats.ready || 0))
        .replace("{already}", String(stats.alreadyOrganized || 0))
        .replace("{collisions}", String(collisions))
        .replace("{blocked}", String(stats.blocked || 0))
        .replace("{destination}", manualDestinationPreview(destination)),
      plan.directoriesToCreate?.length
        ? t("newFolderWillBeCreated")
          .replace("{destination}", plan.directoriesToCreate.join(", "))
        : "",
      t("manualMoveProtected"),
      ...details,
    ].filter(Boolean).join(" ");
    el.categorizationConfirmSummary.classList.remove("hidden");
    const canMove = (stats.ready || 0) + (stats.alreadyOrganized || 0) > 0;
    el.categorizationApplyBtn.classList.add("hidden");
    el.categorizationConfirmBtn.classList.toggle("hidden", !canMove);
    if (!canMove) el.categorizationError.textContent = t("manualMoveNoReady");
  } catch (error) {
    categorizationPlan = null;
    categorizationPlanDestination = "";
    el.categorizationError.textContent = String(error);
  } finally {
    state.reviewBusy = false;
    state.planning = false;
    renderBusyModal();
    updateCategorizationPicker();
    if (categorizationPlan) {
      el.categorizationApplyBtn.classList.add("hidden");
      const stats = categorizationPlan.stats || {};
      el.categorizationConfirmBtn.classList.toggle(
        "hidden", !((stats.ready || 0) + (stats.alreadyOrganized || 0) > 0));
    }
  }
}

async function confirmManualMove() {
  const { destination, error: destinationError } =
    validatedCategorizationDestination();
  if (destinationError || categorizationPlanDestination !== destination) {
    el.categorizationError.textContent =
      destinationError || t("ruleDestinationChooseExisting");
    updateCategorizationPicker();
    return;
  }
  const items = [...state.categorizationItems];
  if (!destination || !items.length || !categorizationPlan || state.reviewBusy
      || state.planning || state.executing || workspaceReadOnly()) return;
  const plan = categorizationPlan;
  const nextPath = categorizationNextPath(items);
  const scrollTop = el.packageList?.scrollTop || 0;
  state.reviewBusy = true;
  state.executing = true;
  state.error = "";
  updateCategorizationPicker();
  renderBusyModal();
  try {
    // Paint the busy popup before starting the move. The backend command
    // itself runs on a blocking worker, so Windows should not mark the
    // window as not responding even while the restore manifest is built.
    await nextPaint();
    const result = await invoke("execute_manual_organization", {
      folder: state.folder,
      language: state.language,
      selectedPaths: items.map((item) => item.path),
      destination,
    });
    state.plan = null;
    state.notice = [
      t("categorizationSaved").replace("{count}", String(result.moved || 0)),
      result.protectedFoldersAdded?.length
        ? t("manualMoveProtectedDone")
          .replace("{folders}", result.protectedFoldersAdded.join(", "))
        : "",
    ].filter(Boolean).join(" ");
    if (result.errors?.length) state.error = result.errors.join(" · ");
    if (result.blocked || result.collisions) {
      state.error = [
        state.error,
        t("manualMoveConfirmSummary")
          .replace("{ready}", String(result.moved || 0))
          .replace("{already}", String(result.alreadyOrganized || 0))
          .replace("{collisions}", String(result.collisions || 0))
          .replace("{blocked}", String(result.blocked || 0))
          .replace("{destination}", manualDestinationPreview(destination)),
      ].filter(Boolean).join(" ");
    }
    closeCategorizationModal();
    try {
      state.workspaceStore = await invoke("load_workspace", { folder: state.folder });
    } catch (_) {}
    state.reviewBusy = false;
    state.executing = false;
    renderBusyModal();
    const movedDestinationPaths = (plan.items || [])
      .filter((item) => item.planStatus.startsWith("ready")
        || item.planStatus === "already_organized")
      .map((item) => item.destinationPath)
      .filter(Boolean);
    const byPath = await rescanAfterCategorization({
      nextPath,
      scrollTop,
      focusPath: movedDestinationPaths[0] || "",
    });
    for (const item of items) {
      state.selectedForCategorization.delete(item.id);
      const refreshed = byPath.get(item.path);
      if (refreshed && needsCategorization(refreshed)) {
        state.selectedForCategorization.add(refreshed.id);
      }
    }
    void loadProtectedDirectories().then(() => render());
    render();
  } catch (error) {
    state.error = String(error);
    if (el.categorizationError && !el.categorizationModal.classList.contains("hidden")) {
      el.categorizationError.textContent = state.error;
    }
  } finally {
    state.reviewBusy = false;
    state.executing = false;
    render();
  }
}

function buildPreviewNotes(item) {
  const notes = document.createElement("div");
  notes.className = "preview-notes";

  const makeRule = document.createElement("button");
  makeRule.type = "button";
  makeRule.className = "secondary-btn compact-btn preview-make-rule";
  makeRule.textContent = t("createRuleFromPackage");
  makeRule.disabled = !state.workspaceStore || state.toolsBusy;
  makeRule.addEventListener("click", () => openRuleFromPackage(item));

  notes.append(makeRule);
  return notes;
}

// Pre-fills a rule from a package: destination = where it goes now, filters
// taken from what the scan detected, each one optional.
function openRuleFromPackage(item) {
  if (!el.ruleFromPackageModal || !item) return;
  state.ruleFromPackageItem = item;
  el.ruleFromPackageName.textContent = item.relativePath || item.name;
  populateRuleSelects();
  const destination = stripDestinationPrefix(
    destinationWithoutPackages(item.destinationPath));
  el.ruleFromPackageDestination.value = destination;
  ruleFromPackageDestinationMode = inferredRuleDestinationMode(destination);
  ruleFromPackageDestinationPicker?.syncSelection();
  updateRuleFromPackageDestinationUI();
  el.ruleFromPackageRuleName.value = item.subCategory || item.category || item.name.replace(/\.package$/i, "");

  el.ruleFromPackageFilters.innerHTML = "";
  const filters = [
    { key: "category", label: t("category"), value: item.category },
    { key: "subCategory", label: t("subCategory"), value: item.subCategory },
    { key: "detectedFrom", label: t("ruleDetected"), value: (item.detectedFrom || [])[0] },
  ];
  for (const filter of filters) {
    if (!filter.value) continue;
    const row = document.createElement("label");
    row.className = "tool-check rule-filter-row";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = filter.key !== "detectedFrom"; // category/subcategory on by default
    checkbox.dataset.filterKey = filter.key;
    checkbox.dataset.filterValue = filter.value;
    const span = document.createElement("span");
    span.textContent = `${filter.label}: ${filter.value}`;
    row.append(checkbox, span);
    el.ruleFromPackageFilters.appendChild(row);
  }
  // Optional "name contains" with the creator-like prefix as a hint.
  const nameRow = document.createElement("label");
  nameRow.className = "tool-check rule-filter-row";
  const nameCheck = document.createElement("input");
  nameCheck.type = "checkbox";
  nameCheck.id = "rule-from-package-namecontains-check";
  const nameSpan = document.createElement("span");
  nameSpan.textContent = `${t("nameContains")}: `;
  const nameInput = document.createElement("input");
  nameInput.type = "text";
  nameInput.className = "text-input";
  nameInput.id = "rule-from-package-namecontains";
  nameInput.value = (item.name.match(/^[A-Za-z0-9]+/) || [""])[0];
  nameInput.addEventListener("input", () => { nameCheck.checked = !!nameInput.value.trim(); });
  nameSpan.appendChild(nameInput);
  nameRow.append(nameCheck, nameSpan);
  el.ruleFromPackageFilters.appendChild(nameRow);

  el.ruleFromPackageModal.classList.remove("hidden");
  el.ruleFromPackageModal.setAttribute("aria-hidden", "false");
}

function closeRuleFromPackage() {
  if (!el.ruleFromPackageModal) return;
  state.ruleFromPackageItem = null;
  el.ruleFromPackageModal.classList.add("hidden");
  el.ruleFromPackageModal.setAttribute("aria-hidden", "true");
}

async function createRuleFromPackage() {
  const profile = activeWorkspaceProfile();
  if (!profile) return;
  const { destination, error } = validatedRuleDestination(
    el.ruleFromPackageDestination, ruleFromPackageDestinationMode);
  if (error) {
    updateRuleFromPackageDestinationUI();
    el.ruleFromPackageDestination.focus();
    return;
  }
  const rule = {
    id: `rule-${Date.now()}`,
    name: el.ruleFromPackageRuleName.value.trim() || `Rule ${profile.rules.length + 1}`,
    enabled: true,
    category: null,
    subCategory: null,
    detectedFrom: null,
    nameContains: null,
    pathContains: null,
    destination,
  };
  for (const checkbox of el.ruleFromPackageFilters.querySelectorAll("input[type=checkbox][data-filter-key]")) {
    if (checkbox.checked) rule[checkbox.dataset.filterKey] = checkbox.dataset.filterValue;
  }
  const nameInput = document.querySelector("#rule-from-package-namecontains");
  const nameCheck = document.querySelector("#rule-from-package-namecontains-check");
  if (nameCheck?.checked && nameInput?.value.trim()) rule.nameContains = nameInput.value.trim();
  const hasCriteria = [rule.category, rule.subCategory, rule.detectedFrom,
    rule.nameContains, rule.pathContains].some(Boolean);
  if (!hasCriteria && !window.confirm(t("ruleCatchAllConfirm"))) return;
  profile.rules.push(rule);
  closeRuleFromPackage();
  await persistWorkspaceStore();
}

function evidenceSourceLabel(source) {
  return {
    ManualReview: t("whySourceManualReview"),
    InternalCreator: t("whySourceInternalCreator"),
    InternalScriptIdentity: t("whySourceInternalScriptIdentity"),
    ModName: t("whySourceModName"),
    ModFolderCompanion: t("whySourceModFolderCompanion"),
    NRaasInternal: t("whySourceNRaasInternal"),
    "STBL→Slider": t("whySourceStblSlider"),
  }[source] || source;
}

function buildClassificationEvidence(item) {
  const section = document.createElement("section");
  section.className = "preview-why";
  section.setAttribute("aria-label", t("whyCategory"));
  const title = document.createElement("strong");
  title.className = "preview-why-title";
  title.textContent = t("whyCategory");

  const categoryParts = [...new Set(
    [item.category, item.subCategory, item.gender, item.age, item.species]
      .filter(Boolean)
  )];
  const category = categoryParts.join(" › ") || statusLabel(item.status);
  const sources = [...new Set((item.detectedFrom || []).filter(Boolean)
    .map(evidenceSourceLabel))];
  const confidence = confidenceLabel(item.classificationConfidence).toLocaleLowerCase();
  const checked = sources.length
    ? sources.join(", ")
    : item.resourceCount
      ? t("whyCheckedResources").replace("{count}", String(item.resourceCount))
      : t("whyCheckedNothing");
  const manual = item.classificationConfidence === "manual" ||
    (item.detectedFrom || []).includes("ManualReview");

  let summaryText;
  if (manual) summaryText = t("whySummaryManual");
  else if (item.status === "mixed") summaryText = t("whySummaryMixed");
  else if (item.status === "needs_review") summaryText = t("whySummaryReview");
  else if (item.status === "unknown") {
    summaryText = t("whySummaryUnknown").replace("{checked}", checked);
  } else if (item.status === "invalid") {
    summaryText = t("whySummaryInvalid").replace("{checked}", checked);
  } else if (sources.length) {
    summaryText = t("whySummaryClassified")
      .replace("{source}", sources.join(" + "))
      .replace("{category}", category)
      .replace("{confidence}", confidence);
  } else {
    summaryText = t("whySummaryClassifiedNoSource")
      .replace("{category}", category)
      .replace("{confidence}", confidence);
  }
  const summary = document.createElement("p");
  summary.className = "preview-why-summary";
  summary.textContent = summaryText;
  section.append(title, summary);

  const candidates = [...new Set((item.candidateDestinations || []).filter(Boolean))];
  if (candidates.length && ["mixed", "needs_review", "unknown"].includes(item.status)) {
    const line = document.createElement("p");
    line.className = "preview-why-candidates";
    line.textContent = t("whyCandidates")
      .replace("{destinations}", candidates.join(" · "));
    section.appendChild(line);
  }
  if (["mixed", "needs_review", "unknown"].includes(item.status)) {
    const next = document.createElement("p");
    next.className = "preview-why-next";
    next.textContent = t("whyNextReview");
    section.appendChild(next);
  } else if (item.status === "invalid") {
    const next = document.createElement("p");
    next.className = "preview-why-next";
    next.textContent = t("whyNextInvalid");
    section.appendChild(next);
  }

  const chips = [...new Set([
    ...sources,
    ...categoryParts,
    t("whyConfidence").replace("{confidence}", confidenceLabel(item.classificationConfidence)),
  ])].slice(0, 8);
  if (chips.length) {
    const chipRow = document.createElement("div");
    chipRow.className = "preview-why-chips";
    for (const chipText of chips) {
      const chip = document.createElement("span");
      chip.className = "preview-why-chip";
      chip.textContent = chipText;
      chip.title = chipText;
      chipRow.appendChild(chip);
    }
    section.appendChild(chipRow);
  }

  if (item.classificationReason) {
    const details = document.createElement("details");
    details.className = "preview-why-technical";
    const disclosure = document.createElement("summary");
    disclosure.textContent = t("whyTechnicalEvidence");
    const raw = document.createElement("code");
    raw.textContent = item.classificationReason;
    details.append(disclosure, raw);
    section.appendChild(details);
  }
  return section;
}

let previewRenderKey = null;
function renderPreview() {
  const item = state.items.find((candidate) => candidate.id === state.selectedId);
  const key = [item, state.language, state.folder, state.workspaceStore,
    state.toolsBusy, state.reviewBusy, item && state.packagePreviews[item.path],
    item && !!state.packagePreviewLoading[item.path],
    item && state.packagePreviewErrors[item.path],
    state.technicalDetailsVersion, item && state.technicalDetailsOpen.has(item.path),
    state.scanning, state.duplicatesBusy, state.conflictsBusy];
  if (sameRenderKey(previewRenderKey, key)) return;
  previewRenderKey = key;
  const previewScrollTop = el.previewCard.scrollTop;
  el.previewCard.innerHTML = "";

  if (!item) {
    const empty = document.createElement("div");
    empty.className = "preview-empty";
    empty.textContent = t("selectPackage");
    el.previewCard.appendChild(empty);
    return;
  }

  const header = document.createElement("div");
  header.className = "preview-header";
  const name = document.createElement("h3");
  name.textContent = item.name;
  const badge = document.createElement("span");
  badge.className = `status-badge status-${item.status}`;
  badge.textContent = statusLabel(item.status);
  header.append(name, badge);

  const meta = document.createElement("div");
  meta.className = "preview-meta";
  appendMeta(meta, t("creator"), item.creator);
  appendMeta(meta, t("modName"), item.modName);
  appendMeta(meta, t("gameplayCategory"), item.gameplayCategory);
  appendMeta(meta, t("category"), item.category);
  appendMeta(meta, t("subCategory"), item.subCategory);
  appendMeta(meta, t("gender"), item.gender);
  appendMeta(meta, t("age"), item.age);
  appendMeta(meta, t("species"), item.species);
  appendMeta(meta, t("usageCategories"), item.usageCategories);
  appendMeta(meta, t("resources"), `${item.resourceCount} · ${(item.resourceTypes || []).join(", ")}`);
  appendMeta(meta, t("originalPath"), item.relativePath);
  const outsidePackages = isOutsidePackages(item);
  appendMeta(meta, t("suggestedDestination"), outsidePackages ? t("outsidePackages") : (item.destinationPath || t("noDestination")));
  meta.appendChild(buildClassificationEvidence(item));
  meta.appendChild(buildTagsEditor(item));
  const notes = buildPreviewNotes(item);

  const rule = customRuleFor(item);
  const reason = ineligibleReason(item);
  if (rule && eligibleForPlan(item)) {
    appendMeta(meta, t("organizationPlan"), t("ruleSendsTo").replace("{rule}", rule.name || "—").replace("{destination}", rule.destination));
  } else if (reason) {
    appendMeta(meta, t("organizationPlan"), reason);
  }

  const thumbWrap = document.createElement("button");
  thumbWrap.type = "button";
  thumbWrap.className = "package-preview-thumb-wrap";
  thumbWrap.title = t("previewOpenLocation");
  thumbWrap.addEventListener("click", () => revealSafe(item.path));
  const preview = state.packagePreviews[item.path];
  if (preview?.thumbnailBase64) {
    const image = document.createElement("img");
    image.className = "package-preview-thumb";
    image.alt = item.name;
    image.src = `data:${preview.mimeType || "image/png"};base64,${preview.thumbnailBase64}`;
    thumbWrap.appendChild(image);
  } else {
    const empty = document.createElement("span");
    empty.className = "package-preview-thumb-empty";
    empty.innerHTML = `<img class="package-preview-llama" src="${noPreviewImage}" alt="" aria-hidden="true" />`;
    const label = document.createElement("small");
    label.textContent = state.packagePreviewLoading[item.path]
      ? t("previewLoading")
      : t("previewUnavailable");
    empty.appendChild(label);
    thumbWrap.appendChild(empty);
  }

  el.previewCard.append(thumbWrap, header, notes, meta);

  if (!(item.path in state.packagePreviews)
      && !state.packagePreviewLoading[item.path]
      && !state.packagePreviewErrors[item.path]) {
    queueMicrotask(() => loadPackagePreview(item));
  }

  const existingManual = manualClassificationForItem(item);
  const hasManual = !!existingManual
    || item.classificationConfidence === "manual"
    || (item.detectedFrom || []).includes("ManualReview");
  if (needsCategorization(item) || hasManual) {
    const review = document.createElement("div");
    review.className = "manual-review-box";
    const title = document.createElement("strong");
    title.textContent = t("manualCategorization");
    const hint = document.createElement("small");
    hint.textContent = workspaceReadOnly()
      ? t("categorizationReadOnly")
      : hasManual && item.destinationPath
        ? `${t("finalDestination").replace("{destination}", item.destinationPath)} · ${t("manualCategorizationHint")}`
        : t("manualCategorizationHint");
    const actions = document.createElement("div");
    actions.className = "preview-actions";
    const categorize = document.createElement("button");
    categorize.type = "button";
    categorize.className = "primary-btn";
    categorize.textContent = t("categorizePackage");
    categorize.disabled = state.reviewBusy || workspaceReadOnly();
    categorize.title = workspaceReadOnly() ? t("categorizationReadOnly") : "";
    categorize.addEventListener("click", () => openCategorizationModal([item]));
    actions.appendChild(categorize);
    if (hasManual) {
      const clear = document.createElement("button");
      clear.type = "button";
      clear.className = "secondary-btn";
      clear.textContent = t("clearManualCategorization");
      clear.disabled = state.reviewBusy || workspaceReadOnly();
      clear.title = workspaceReadOnly() ? t("categorizationReadOnly") : "";
      clear.addEventListener("click", () => applyManualCategorization([item], ""));
      actions.appendChild(clear);
    }
    review.append(title, hint, actions);
    el.previewCard.appendChild(review);
  }
  if (item.warnings?.length) {
    const warnings = document.createElement("div");
    warnings.className = "warning-box";
    const title = document.createElement("strong");
    title.textContent = t("warnings");
    const list = document.createElement("ul");
    for (const warning of item.warnings) {
      const li = document.createElement("li");
      li.textContent = warning;
      list.appendChild(li);
    }
    warnings.append(title, list);
    el.previewCard.appendChild(warnings);
  }

  const technical = document.createElement("div");
  technical.className = "technical-details";
  renderTechnicalDetails(technical, item);
  el.previewCard.appendChild(technical);
  el.previewCard.scrollTop = previewScrollTop;
}

function setPlanSelection(item, checked, shiftKey = false) {
  state.managerSelectionAnchorId = applySelectionClick({
    items: visibleItems(),
    selected: state.selectedForPlan,
    anchorKey: state.managerSelectionAnchorId,
    targetKey: item.id,
    keyOf: (candidate) => candidate.id,
    canSelect: eligibleForPlan,
    checked,
    shiftKey,
  });
  state.plan = null;
  state.planError = "";
  renderResults(true);
}

function setCategorizationSelection(item, checked, shiftKey = false) {
  state.categorizationSelectionAnchorId = applySelectionClick({
    items: visibleItems(),
    selected: state.selectedForCategorization,
    anchorKey: state.categorizationSelectionAnchorId,
    targetKey: item.id,
    keyOf: (candidate) => candidate.id,
    canSelect: needsCategorization,
    checked,
    shiftKey,
  });
  renderResults(true);
}

function createPackageRow(item) {
  const row = document.createElement("div");
  row.className =
    "package-row" +
    (item.id === state.selectedId ? " active" : "") +
    (state.selectedForPlan.has(item.id) ? " plan-selected" : "") +
    (state.selectedForCategorization.has(item.id) ? " categorization-selected" : "");
  row.title = item.path;
  row.dataset.packageId = item.id;
  row.tabIndex = 0;
  row.setAttribute("role", "button");

  const selection = document.createElement("label");
  selection.className = "package-check";
  const eligible = eligibleForPlan(item);
  const queueItem = needsCategorization(item);
  selection.title = eligible
    ? t("selected")
    : queueItem
      ? `${t("selectForCategorization")} · ${ineligibleReason(item) || t("needsCategorization")}`
      : (ineligibleReason(item) || t("notEligible"));

  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.checked = eligible
    ? state.selectedForPlan.has(item.id)
    : state.selectedForCategorization.has(item.id);
  checkbox.disabled = !eligible && !queueItem;
  checkbox.title = selection.title;
  checkbox.setAttribute("aria-label", selection.title);
  checkbox.addEventListener("click", (event) => {
    event.stopPropagation();
    if (queueItem) setCategorizationSelection(item, checkbox.checked, event.shiftKey);
    else setPlanSelection(item, checkbox.checked, event.shiftKey);
  });
  selection.appendChild(checkbox);

  const main = document.createElement("div");
  main.className = "package-main";
  const name = document.createElement("strong");
  name.textContent = item.name;
  const details = document.createElement("span");
  const manual = item.classificationConfidence === "manual"
    || (item.detectedFrom || []).includes("ManualReview");
  details.textContent = manual && item.destinationPath
    ? `${t("manualBadge")} · ${item.destinationPath}`
    : queueItem
      ? `${statusLabel(item.status)} · ${ineligibleReason(item) || t("needsCategorization")}`
      : [item.category, item.subCategory, item.gender, item.age]
        .filter(Boolean)
        .join(" › ") || statusLabel(item.status);
  details.title = details.textContent;
  main.append(name, details);

  const side = document.createElement("div");
  side.className = "package-side";
  const source = document.createElement("span");
  source.textContent = (item.detectedFrom || []).join(" + ") || "—";
  const badge = document.createElement("span");
  badge.className = `status-dot status-${item.status}`;
  badge.setAttribute("aria-label", statusLabel(item.status));
  side.append(source, badge);
  if (item.alreadyOrganized) {
    const organized = document.createElement("span");
    organized.className = "organized-badge";
    organized.textContent = t("alreadyOrganized");
    side.appendChild(organized);
  }
  if (manual) {
    const manualBadge = document.createElement("span");
    manualBadge.className = "manual-badge";
    manualBadge.textContent = t("manualBadge");
    side.appendChild(manualBadge);
  } else if (queueItem) {
    const queueBadge = document.createElement("span");
    queueBadge.className = "categorization-badge";
    queueBadge.textContent = t("needsCategorization");
    side.appendChild(queueBadge);
  }

  row.append(selection, main, side);

  const choose = () => {
    if (state.selectedId === item.id) return;
    state.selectedId = item.id;
    updateActiveVirtualRow(el.packageList, "packageId", item.id, "active");
    renderPreview();
  };
  row.addEventListener("click", (event) => {
    if ((event.ctrlKey || event.metaKey || event.shiftKey)
        && (eligibleForPlan(item) || needsCategorization(item))) {
      event.preventDefault();
      state.selectedId = item.id;
      if (needsCategorization(item)) {
        const checked = event.shiftKey
          ? true
          : !state.selectedForCategorization.has(item.id);
        setCategorizationSelection(item, checked, event.shiftKey);
      } else {
        const checked = event.shiftKey ? true : !state.selectedForPlan.has(item.id);
        setPlanSelection(item, checked, event.shiftKey);
      }
      return;
    }
    choose();
  });
  row.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      choose();
    }
  });

  return row;
}

function renderManagerVirtualRows(items, force = false) {
  const view = virtualViews.manager;
  const changed = view.items !== items;
  if (changed) {
    view.items = items;
    view.start = -1;
    view.end = -1;
    el.packageList.scrollTop = 0;
  }

  if (!items.length) {
    view.start = 0;
    view.end = 0;
    const empty = document.createElement("div");
    empty.className = "list-empty";
    empty.textContent = t("noResults");
    el.packageList.replaceChildren(empty);
    return;
  }

  const { start, end } = virtualRange(el.packageList, items.length, MANAGER_ROW_STRIDE);
  if (!force && !changed && start === view.start && end === view.end) return;
  view.start = start;
  view.end = end;

  const fragment = document.createDocumentFragment();
  if (start > 0) fragment.appendChild(virtualSpacer(start * MANAGER_ROW_STRIDE));
  for (let index = start; index < end; index += 1) {
    fragment.appendChild(createPackageRow(items[index]));
  }
  if (end < items.length) {
    fragment.appendChild(virtualSpacer((items.length - end) * MANAGER_ROW_STRIDE));
  }
  el.packageList.replaceChildren(fragment);
}

function scheduleManagerVirtualRows() {
  const view = virtualViews.manager;
  if (view.raf) return;
  view.raf = window.requestAnimationFrame(() => {
    view.raf = 0;
    if (state.tab === "manager" && state.stats) {
      renderManagerVirtualRows(visibleItems());
    }
  });
}

function renderResults(forceRows = false) {
  renderProtectedFoldersSummary();
  renderCategorizationBar();
  const hasScan = !!state.stats;
  el.emptyState.classList.toggle("hidden", hasScan);
  el.resultsState.classList.toggle("hidden", !hasScan);

  if (!hasScan) {
    virtualViews.manager.items = null;
    renderPreview();
    renderSelectionSummary();
    return;
  }

  const items = visibleItems();
  if (!items.some((item) => item.id === state.selectedId)) {
    state.selectedId = items[0]?.id || "";
  }

  renderManagerVirtualRows(items, forceRows);
  renderPreview();
  renderSelectionSummary();
}

function renderOrganizationReview() {
  const review = state.organizationReview;
  const visible = !!review && ((review.moved ?? 0) > 0 || (review.duplicates ?? 0) > 0 || (review.collisions ?? 0) > 0);

  el.organizationReviewPanel?.classList.toggle("hidden", !visible);
  if (!visible) return;

  el.organizationReviewSummary.textContent =
    `${review.moved ?? 0} ${t("organizedPackages")} · ${review.duplicates ?? 0} ${t("duplicatesPending")} · ${review.collisions ?? 0} ${t("collisionsPending")}`;

  el.reviewDuplicatesBtn.classList.toggle("hidden", !(review.duplicates > 0));
  el.reviewCollisionsBtn.classList.toggle("hidden", !(review.collisions > 0));
}

function renderCollisionReview() {
  if (!el.collisionReviewList) return;
  el.collisionReviewList.innerHTML = "";

  for (const item of state.organizationCollisionItems || []) {
    const card = document.createElement("article");
    card.className = "collision-review-item";

    const title = document.createElement("strong");
    title.textContent = item.name || item.sourceRelativePath || "package";

    const paths = document.createElement("div");
    paths.className = "collision-review-paths";
    for (const [label, value] of [
      [t("current"), item.sourceRelativePath],
      [t("proposed"), item.destinationRelativePath || t("noDestination")],
    ]) {
      const line = document.createElement("div");
      const key = document.createElement("span");
      key.textContent = label;
      const code = document.createElement("code");
      code.textContent = value || "—";
      line.append(key, code);
      paths.appendChild(line);
    }

    card.append(title, paths);

    if (item.warnings?.length) {
      const note = document.createElement("div");
      note.className = "collision-review-warning";
      note.textContent = item.warnings.join(" ");
      note.title = note.textContent;
      card.appendChild(note);
    }

    el.collisionReviewList.appendChild(card);
  }
}

function openCollisionReview() {
  if (!state.organizationCollisionItems?.length) return;
  renderCollisionReview();
  el.collisionReviewModal.classList.remove("hidden");
  el.collisionReviewModal.setAttribute("aria-hidden", "false");
}

function closeCollisionReview() {
  el.collisionReviewModal.classList.add("hidden");
  el.collisionReviewModal.setAttribute("aria-hidden", "true");
}

function renderPlan() {
  const plan = state.plan;
  if (!plan) return;

  const stats = plan.stats || {};
  const collisions =
    (stats.collisionSameContent ?? 0) + (stats.collisionDifferentContent ?? 0);

  el.planStatSelected.textContent = stats.selected ?? 0;
  el.planStatReady.textContent = stats.ready ?? 0;
  el.planStatKept.textContent = stats.keptUncategorized ?? 0;
  el.planStatSkipped.textContent = stats.duplicateSkipped ?? 0;
  el.planStatCollisions.textContent = collisions;
  el.planStatBlocked.textContent = stats.blocked ?? 0;
  if (el.planStatReview) el.planStatReview.textContent = stats.review ?? 0;
  el.planStatFolders.textContent = stats.directoriesToCreate ?? 0;
  el.planExecuteBtn.disabled = !planCanExecute(plan) || state.executing;
  const movable = (stats.ready ?? 0) + (stats.review ?? 0);
  if (el.planFooterMessage) {
    el.planFooterMessage.textContent = movable > 0
      ? t("reviewBeforeMove")
      : collisions > 0 && collisions >= (stats.selected ?? 0)
        ? t("planNothingReadyCollisions")
        : t("planNothingReady");
  }
  el.planExecuteBtn.title = movable > 0 ? "" : el.planFooterMessage?.textContent || "";
  // Collisions are reviewed in Cleanup, under their own state filter.
  el.planReviewCleanupBtn?.classList.toggle("hidden", collisions === 0);

  // Keep the rendered preview in memory while the plan object is unchanged.
  // Closing and reopening the modal must not rebuild thousands of DOM nodes.
  if (el.planModal.__renderedPlan === plan) return;
  el.planModal.__renderedPlan = plan;

  el.planItems.innerHTML = "";
  const itemsFragment = document.createDocumentFragment();
  // Destination collisions inside the plan: one copy stays ready, the others
  // are skipped. Group them so the user can swap which copy is kept.
  const planDestinationGroups = new Map();
  for (const item of plan.items || []) {
    if (!item.destinationRelativePath) continue;
    const key = item.destinationRelativePath.replaceAll("/", "\\").toLowerCase();
    if (!planDestinationGroups.has(key)) planDestinationGroups.set(key, []);
    planDestinationGroups.get(key).push(item);
  }
  for (const item of plan.items || []) {
    const card = document.createElement("article");
    card.className = `plan-item plan-${item.planStatus}`;

    const top = document.createElement("div");
    top.className = "plan-item-top";
    const name = document.createElement("strong");
    name.textContent = item.name;
    name.title = item.name;
    const badge = document.createElement("span");
    badge.className = `plan-status plan-status-${item.planStatus}`;
    badge.textContent = planStatusLabel(item.planStatus);
    top.append(name, badge);

    const paths = document.createElement("div");
    paths.className = "plan-paths";
    for (const [label, path] of [
      [t("current"), item.sourceRelativePath],
      [t("proposed"), item.destinationRelativePath || t("noDestination")],
    ]) {
      const line = document.createElement("div");
      const span = document.createElement("span");
      span.textContent = label;
      const code = document.createElement("code");
      code.textContent = path;
      code.title = path;
      line.append(span, code);
      paths.appendChild(line);
    }

    card.append(top, paths);

    if (item.classificationReason) {
      const reason = document.createElement("div");
      reason.className = "plan-reason";
      const label = document.createElement("span");
      label.textContent = t("classificationReason");
      const code = document.createElement("code");
      code.textContent = item.classificationReason;
      code.title = item.classificationReason;
      reason.append(label, code);
      card.appendChild(reason);
    }

    if (item.warnings?.length) {
      const note = document.createElement("div");
      note.className = "plan-warning";
      note.textContent = item.warnings.join(" ");
      card.appendChild(note);
    }

    const destinationGroup = item.destinationRelativePath
      ? planDestinationGroups.get(
          item.destinationRelativePath.replaceAll("/", "\\").toLowerCase()) || []
      : [];
    const keptCopy = destinationGroup.find((other) => other.planStatus === "ready");
    const isCollisionCopy = destinationGroup.length > 1
      && keptCopy
      && (item.planStatus === "ready"
        || item.planStatus === "collision_different_content");
    if (isCollisionCopy) {
      const actions = document.createElement("div");
      actions.className = "plan-item-actions";
      const keepBtn = document.createElement("button");
      keepBtn.type = "button";
      keepBtn.className = "secondary-btn compact-btn plan-keep-btn";
      const isKept = item.planStatus === "ready";
      keepBtn.textContent = isKept ? `✓ ${t("keptThisOne")}` : t("keepThisOne");
      keepBtn.disabled = isKept || state.executing || state.planning;
      keepBtn.addEventListener("click", () => {
        // Swap the kept copy: drop the current winner from the selection
        // and rebuild the plan with this copy instead.
        state.selectedForPlan.delete(keptCopy.id);
        state.selectedForPlan.add(item.id);
        state.plan = null;
        el.planModal.__renderedPlan = null;
        void buildPlan();
      });
      actions.appendChild(keepBtn);
      card.appendChild(actions);
    }
    itemsFragment.appendChild(card);
  }
  el.planItems.appendChild(itemsFragment);

  el.planDirectories.innerHTML = "";
  if (!plan.directoriesToCreate?.length) {
    const empty = document.createElement("div");
    empty.className = "planner-empty";
    empty.textContent = t("noFoldersNeeded");
    el.planDirectories.appendChild(empty);
  } else {
    for (const path of plan.directoriesToCreate) {
      const line = document.createElement("code");
      line.textContent = path;
      el.planDirectories.appendChild(line);
    }
  }

  el.planTree.innerHTML = "";
  const treeFragment = document.createDocumentFragment();
  for (const item of plan.items || []) {
    const row = document.createElement("div");
    row.className = "plan-tree-row";
    const before = document.createElement("code");
    before.textContent = item.sourceRelativePath || "—";
    before.title = before.textContent;
    const arrow = document.createElement("span");
    arrow.textContent = "→";
    const after = document.createElement("code");
    after.textContent = item.destinationRelativePath || "—";
    after.title = after.textContent;
    row.append(before, arrow, after);
    treeFragment.appendChild(row);
  }
  el.planTree.appendChild(treeFragment);

  el.manifestPreviewText.textContent = plan.manifestPreview || "";
}

let restorePlanRenderKey = null;
function renderRestore() {
  const plan = state.restorePlan;
  const hasManifest = !!state.restoreManifest;
  const canExecuteRestore = !!plan?.canExecute;

  el.restoreManifestPath.textContent = state.restoreManifest || t("noManifest");
  el.restoreManifestPath.title = state.restoreManifest;
  el.restorePreviewManifestPath.textContent = state.restoreManifest;
  el.restorePreviewManifestPath.title = state.restoreManifest;
  el.restorePreviewCloseFooterBtn.disabled = state.restoreBusy;

  el.previewRestoreBtn.classList.toggle("hidden", !hasManifest);
  el.previewRestoreBtn.disabled = state.restoreBusy || state.structureBusy;

  el.executeRestoreBtn.classList.toggle("hidden", !canExecuteRestore);
  el.executeRestoreBtn.disabled =
    state.restoreBusy || state.structureBusy || analysisReadsBusy() || workspaceReadOnly();

  if (plan) {
    el.restoreRootCheck.classList.remove("hidden", "match", "mismatch");
    el.restoreRootCheck.classList.add(plan.rootMatchesSelected ? "match" : "mismatch");
    el.restoreManifestRoot.textContent = plan.root || "—";
    el.restoreManifestRoot.title = plan.root || "";
    el.restoreSelectedRoot.textContent = plan.selectedRoot || state.folder || "—";
    el.restoreSelectedRoot.title = plan.selectedRoot || state.folder || "";
    el.restoreRootStatus.textContent = plan.rootMatchesSelected ? t("rootMatch") : t("rootMismatch");
  } else {
    el.restoreRootCheck.classList.add("hidden");
    el.restoreRootCheck.classList.remove("match", "mismatch");
  }

  const stats = plan?.stats || {};
  el.restoreStatTracked.textContent = stats.tracked ?? 0;
  el.restoreStatReady.textContent = stats.readyRestore ?? 0;
  el.restoreStatNew.textContent = stats.newFiles ?? 0;
  el.restoreStatCollisions.textContent = stats.collisions ?? 0;
  el.restoreStatBlocked.textContent = stats.blocked ?? 0;

  if (state.restoreBusy) {
    el.restoreState.textContent = state.pendingAction === "restore"
      ? t("restoring")
      : state.pendingAction === "delete_restore_history_record"
        ? t("deletingHistoryRecord")
        : t("restorePreviewing");
    el.restoreState.className = "scan-state busy";
  } else if (state.restoreError) {
    el.restoreState.textContent = `${t("restoreFailed")}: ${state.restoreError}`;
    el.restoreState.className = "scan-state error";
  } else if (state.restoreNotice) {
    el.restoreState.textContent = state.restoreNotice;
    el.restoreState.className = "scan-state success";
  } else if (plan) {
    el.restoreState.textContent = t("restoreReady");
    el.restoreState.className = "scan-state success";
  } else {
    el.restoreState.textContent = "";
    el.restoreState.className = "scan-state";
  }

  const showRestorePreview = !!plan && state.restorePreviewOpen;
  el.restorePreviewModal.classList.toggle("hidden", !showRestorePreview);
  el.restorePreviewModal.setAttribute("aria-hidden", showRestorePreview ? "false" : "true");
  const planKey = [plan, state.language];
  if (sameRenderKey(restorePlanRenderKey, planKey)) return;
  restorePlanRenderKey = planKey;
  const restoreScrollTop = el.restoreItems.scrollTop;
  el.restoreItems.innerHTML = "";

  if (!plan) return;
  const restoreFragment = document.createDocumentFragment();

  for (const item of plan.items || []) {
    const card = document.createElement("article");
    card.className = `plan-item restore-${item.status}`;

    const top = document.createElement("div");
    top.className = "plan-item-top";
    const name = document.createElement("strong");
    name.textContent =
      item.sourceRelativePath ||
      item.destinationRelativePath ||
      item.sha256.slice(0, 16);
    const badge = document.createElement("span");
    badge.className = `plan-status restore-status-${item.status}`;
    badge.textContent = restoreStatusLabel(item.status);
    top.append(name, badge);

    const paths = document.createElement("div");
    paths.className = "plan-paths";
    if (item.sourceRelativePath) {
      const line = document.createElement("div");
      const label = document.createElement("span");
      label.textContent = t("current");
      const code = document.createElement("code");
      code.textContent = item.sourceRelativePath;
      line.append(label, code);
      paths.appendChild(line);
    }
    if (item.destinationRelativePath) {
      const line = document.createElement("div");
      const label = document.createElement("span");
      label.textContent = t("proposed");
      const code = document.createElement("code");
      code.textContent = item.destinationRelativePath;
      line.append(label, code);
      paths.appendChild(line);
    }

    card.append(top, paths);

    if (item.warnings?.length) {
      const note = document.createElement("div");
      note.className = "plan-warning";
      note.textContent = item.warnings.join(" ");
      card.appendChild(note);
    }

    restoreFragment.appendChild(card);
  }
  el.restoreItems.appendChild(restoreFragment);
  el.restoreItems.scrollTop = restoreScrollTop;
}

function closeRestorePreview() {
  if (state.restoreBusy) return;
  state.restorePreviewOpen = false;
  el.restorePreviewModal.classList.add("hidden");
  el.restorePreviewModal.setAttribute("aria-hidden", "true");
}

function openPlanModal() {
  renderPlan();
  el.planModal.classList.remove("hidden");
  el.planModal.setAttribute("aria-hidden", "false");
}

function closePlanModal() {
  el.planModal.classList.add("hidden");
  el.planModal.setAttribute("aria-hidden", "true");
}

function openConfirm(action) {
  state.pendingAction = action;
  if (action === "organize") {
    el.confirmTitle.textContent = t("confirmOrganizeTitle");
    el.confirmMessage.textContent = t("confirmOrganizeMessage");
    el.confirmActionBtn.textContent = t("organizeSelected");
  } else if (action === "clear_cache") {
    el.confirmTitle.textContent = t("confirmClearCacheTitle");
    el.confirmMessage.textContent = t("confirmClearCacheMessage");
    el.confirmActionBtn.textContent = t("clearCache");
  } else if (action === "remove_empty_folder") {
    el.confirmTitle.textContent = t("confirmRemoveEmptyTitle");
    el.confirmMessage.textContent = `${t("confirmRemoveEmptyMessage")}\n${state.pendingEmptyFolder}`;
    el.confirmActionBtn.textContent = t("removeEmptyFolderAction");
  } else if (action === "remove_empty_folders") {
    el.confirmTitle.textContent = t("confirmRemoveEmptyFoldersTitle");
    el.confirmMessage.textContent = t("confirmRemoveEmptyFoldersMessage")
      .replace("{count}", String(state.pendingEmptyFolders?.length || 0));
    el.confirmActionBtn.textContent = t("removeAllEmptyFolders");
  } else if (action === "add_resource_cfg_folder") {
    el.confirmTitle.textContent = t("confirmAddResourceCfgTitle");
    el.confirmMessage.textContent = t("confirmAddResourceCfgMessage")
      .replace("{lines}", (state.pendingHealthFix?.group?.cfgLines || []).join("\n"));
    el.confirmActionBtn.textContent = t("healthAddToResourceCfg");
  } else if (action === "move_uncovered_folder") {
    const group = state.pendingHealthFix?.group || {};
    el.confirmTitle.textContent = t("confirmMoveUncoveredTitle");
    el.confirmMessage.textContent = t("confirmMoveUncoveredMessage")
      .replace("{count}", String(group.packageCount || 0))
      .replace("{folder}", group.folder || "")
      .replace("{destination}", group.moveDestination || "");
    el.confirmActionBtn.textContent = t("healthMoveToPackages");
  } else if (action === "move_content_patch") {
    const entry = state.pendingContentPatch || {};
    const dateLabel = (secs) => secs
      ? new Date(secs * 1000).toLocaleDateString(state.language === "pt" ? "pt-BR" : state.language === "es" ? "es" : "en")
      : "—";
    el.confirmTitle.textContent = t("confirmContentPatchTitle");
    el.confirmMessage.textContent = entry.destinationExists && entry.destinationIdentical
      ? t("confirmContentPatchIdenticalMessage")
        .replace("{size}", bytesLabel(entry.sourceSize || 0))
        .replace("{source}", entry.relativePath || "")
        .replace("{destination}", displayWindowsPath(entry.destinationPath || ""))
      : entry.destinationExists
        ? t("confirmContentPatchReplaceMessage")
          .replace("{source}", entry.relativePath || "")
          .replace("{destination}", displayWindowsPath(entry.destinationPath || ""))
          .replace("{sourceSize}", bytesLabel(entry.sourceSize || 0))
          .replace("{destinationSize}", bytesLabel(entry.destinationSize || 0))
          .replace("{sourceDate}", dateLabel(entry.sourceModified))
          .replace("{destinationDate}", dateLabel(entry.destinationModified))
        : t("confirmContentPatchMessage")
          .replace("{source}", entry.relativePath || "")
          .replace("{destination}", displayWindowsPath(entry.destinationPath || ""));
    el.confirmActionBtn.textContent = t("healthMoveToContentPatch");
  } else if (action === "restore_quarantine") {
    el.confirmTitle.textContent = t("confirmRestoreQuarantineTitle");
    el.confirmMessage.textContent = t("confirmRestoreQuarantineMessage");
    el.confirmActionBtn.textContent = t("restoreQuarantine");
  } else if (action === "recover_quarantine") {
    el.confirmTitle.textContent = t("confirmRecoverQuarantineTitle");
    el.confirmMessage.textContent = t("confirmRecoverQuarantineMessage");
    el.confirmActionBtn.textContent = t("recoverQuarantine");
  } else if (action === "delete_rule") {
    el.confirmTitle.textContent = t("confirmDeleteRuleTitle");
    el.confirmMessage.textContent =
      `${state.pendingRuleItem?.name || state.pendingRuleItem?.id || ""}\n${t("confirmDeleteRuleMessage")}`;
    el.confirmActionBtn.textContent = t("deleteRule");
  } else if (action === "conflict_correction") {
    const pending = state.pendingConflictCorrection || {};
    const destination = pending.destinationMode === "folder"
      ? pending.destinationFolder
      : t("conflictCorrectionQuarantine");
    let message = t("confirmConflictCorrectionMessage")
      .replace("{keep}", pending.keepName || "")
      .replace("{move}", pending.moveName || "")
      .replace("{destination}", destination || "")
      .replace("{reversible}", pending.destinationMode === "folder"
        ? t("conflictCorrectionReversibleFolder")
        : t("conflictCorrectionReversibleQuarantine"));
    if (pending.otherCount > 0) {
      message += `\n${t("conflictCorrectionMultiple").replace("{count}", String(pending.otherCount))}`;
    }
    el.confirmTitle.textContent = t("confirmConflictCorrectionTitle");
    el.confirmMessage.textContent = message;
    el.confirmActionBtn.textContent = t("conflictCorrectionConfirmAction");
  } else if (action === "quarantine") {
    el.confirmTitle.textContent = t("confirmQuarantineTitle");
    el.confirmMessage.textContent = t("confirmQuarantineMessage");
    el.confirmActionBtn.textContent = t("executeQuarantine");
  } else {
    el.confirmTitle.textContent = t("confirmRestoreTitle");
    el.confirmMessage.textContent = t("confirmRestoreMessage");
    el.confirmActionBtn.textContent = t("executeRestore");
  }
  el.confirmModal.classList.remove("hidden");
  el.confirmModal.setAttribute("aria-hidden", "false");
}

function closeConfirm() {
  if (state.executing || state.restoreBusy || state.quarantineBusy) return;
  state.pendingAction = "";
  state.pendingRestoreHistoryItem = null;
  state.pendingQuarantineItem = null;
  state.pendingHistoryItem = null;
  state.pendingRuleItem = null;
  state.pendingConflictCorrection = null;
  el.confirmModal.classList.add("hidden");
  el.confirmModal.setAttribute("aria-hidden", "true");
}

// One processing popup for every long operation, like the Splitter's busy card.
function currentBusyTask() {
  if (state.executing) return ["busyOrganizingTitle", "busyOrganizingMessage"];
  if (state.planning || state.planRendering) return ["busyPlanTitle", "busyPlanMessage"];
  if (state.quarantineBusy || state.quarantinePlanning) return ["busyQuarantineTitle", "busyQuarantineMessage"];
  if (state.restoreBusy && state.pendingAction === "delete_restore_history_record") {
    return ["deletingHistoryRecord", "confirmDeleteRestoreRecordMessage"];
  }
  if (state.restoreBusy) return ["busyRestoreTitle", "busyRestoreMessage"];
  if (state.healthBusy) return ["busyHealthTitle", "busyHealthMessage"];
  return null;
}

function renderBusyModal() {
  if (!el.busyModal) return;
  // Never stack the generic Working popup over an operation progress popup
  // (scan/duplicates/conflicts already explain what is happening).
  const operationVisible = ["scan", "duplicates", "conflicts"].some((kind) => operationBusy(kind));
  const task = operationVisible ? null : currentBusyTask();
  el.busyModal.classList.toggle("hidden", !task);
  el.busyModal.setAttribute("aria-hidden", String(!task));
  if (!task) return;
  el.busyModalTitle.textContent = t(task[0]);
  el.busyModalMessage.textContent = t(task[1]);
}

// Lets the browser paint the popup before a long synchronous step starts.
function nextPaint() {
  return new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
}

function render() {
  renderLanguage();
  renderTabs();
  renderBusyModal();
  if (state.tab === "restore") {
    renderRestore();
    renderRestoreHistory();
    renderQuarantineHistory();
  }
  if (state.tab === "dashboard") {
    try { renderDashboard(); } catch (error) {
      state.dashboardNotice = String(error);
      if (el.dashboardState) el.dashboardState.textContent = state.dashboardNotice;
    }
  }
  if (state.tab === "duplicates") renderDuplicates();
  if (state.tab === "conflicts") renderConflicts();
  if (state.tab === "tools") renderTools();
  renderAllOperationProgress();
  renderDiagnostics();
  if (state.tab === "dashboard") renderAuditPanel();
  if (state.tab === "structure") renderStructure();
  if (state.tab === "manager") renderOrganizationReview();

  el.folderPath.textContent = state.folder || t("noFolder");
  el.folderPath.title = state.folder;
  el.scanBtn.disabled =
    !state.folder || analysisReadsBusy() || state.auditBusy ||
    state.structureBusy || state.toolsBusy ||
    state.planning || state.executing;
  const hasLoadedLibrary =
    state.items.length > 0 ||
    !!state.duplicatesAnalysis ||
    !!state.conflictsAnalysis;
  el.clearListBtn.classList.toggle("hidden", !hasLoadedLibrary);
  el.clearListBtn.disabled =
    analysisReadsBusy() || state.auditBusy || state.structureBusy ||
    state.planning || state.executing;

  el.chooseFolderBtn.disabled =
    analysisReadsBusy() || state.auditBusy || state.restoreBusy ||
    state.quarantineBusy || state.structureBusy || state.planning || state.executing;

  if (state.executing) {
    el.scanState.textContent = t("executing");
    el.scanState.className = "scan-state busy";
  } else if (state.planError) {
    el.scanState.textContent = `${t("planFailed")}: ${state.planError}`;
    el.scanState.className = "scan-state error";
  } else if (state.scanning) {
    el.scanState.textContent = t("scanning");
    el.scanState.className = "scan-state busy";
  } else if (state.error) {
    el.scanState.textContent = `${t("scanFailed")}: ${state.error}`;
    el.scanState.className = "scan-state error";
  } else if (state.notice) {
    el.scanState.textContent = state.notice;
    el.scanState.className = "scan-state success";
  } else if (state.stats) {
    el.scanState.textContent = t("scanComplete");
    el.scanState.className = "scan-state success";
  } else {
    el.scanState.textContent = "";
    el.scanState.className = "scan-state";
  }

  if (state.tab === "manager") renderResults(true);
  if (state.plan && !el.planModal.classList.contains("hidden")) renderPlan();
}

function clearLoadedLibrary() {
  if (
    analysisReadsBusy() ||
    state.planning ||
    state.executing ||
    state.restoreBusy ||
    state.structureBusy
  ) return;

  state.items = [];
  state.stats = null;
  state.selectedId = "";
  state.selectedForPlan.clear();
  state.search = "";
  state.status = "pending";
  state.plan = null;
  state.planError = "";
  state.notice = "";
  state.error = "";
  state.organizationReview = null;
  state.organizationCollisionItems = [];

  state.analysisStatus.manager = "cleared";

  state.quarantineSelected.clear();
  state.quarantinePlan = null;
  state.packagePreviews = {};
  state.packagePreviewLoading = {};
  state.packagePreviewErrors = {};
  state.technicalDetails = {};
  state.technicalDetailsErrors = {};
  state.technicalDetailsOpen.clear();

  state.operations.scan = null;
  closePlanModal();
  closeCollisionReview();
  persistPreferences();
  render();
}

function clearDuplicatesList() {
  if (analysisReadsBusy() || state.auditBusy) return;
  state.duplicatesAnalysis = null;
  state.duplicatesError = "";
  state.duplicatesNotice = "";
  state.duplicateSelectedId = "";
  state.quarantineSelected.clear();
  state.quarantinePlan = null;
  state.operations.duplicates = null;
  state.analysisStatus.duplicates = "cleared";
  closeDuplicateDetails();
  render();
}
function clearConflictsList() {
  if (analysisReadsBusy() || state.auditBusy) return;
  state.conflictsAnalysis = null;
  state.conflictsError = "";
  state.conflictsNotice = "";
  state.conflictSelectedId = "";
  state.operations.conflicts = null;
  state.analysisStatus.conflicts = "cleared";
  closeConflictDetails();
  render();
}
async function chooseFolder() {
  if (analysisReadsBusy() || state.auditBusy || state.restoreBusy ||
      state.quarantineBusy || state.executing) return;
  const selected = await open({
    directory: true,
    multiple: false,
    title: t("chooseModsFolder"),
    defaultPath: state.folder || undefined,
  });
  if (!selected || Array.isArray(selected) || analysisReadsBusy() ||
      state.auditBusy || state.restoreBusy || state.quarantineBusy ||
      state.executing) return;
  state.analysisRunId += 1;
  state.analysisStatus = { manager: "not_run", duplicates: "not_run", conflicts: "not_run" };
  state.folder = selected;
  persistPreferences();
  window.dispatchEvent(new CustomEvent("s3cc-folder-changed", { detail: state.folder }));
  state.items = [];
  state.stats = null;
  state.selectedId = "";
  state.selectedForPlan.clear();
  state.selectedForCategorization.clear();
  state.categorizationSelectionAnchorId = "";
  state.managerSelectionAnchorId = "";
  state.protectedDirectories = [];
  state.protectedSelectionAnchorPath = "";
  state.protectedTreeExpanded = new Set();
  state.protectedTreeDefaultsFor = "";
  state.error = "";
  state.planError = "";
  state.notice = "";
  state.plan = null;
  state.organizationReview = null;
  state.organizationCollisionItems = [];
  state.duplicatesAnalysis = null;
  state.duplicatesError = "";
  state.duplicatesNotice = "";
  state.duplicateSelectedId = "";
  state.conflictsAnalysis = null;
  state.conflictsError = "";
  state.conflictsNotice = "";
  state.conflictSelectedId = "";
  state.conflictMarks = {};
  applyPersistentDecisionRecords([]);
  state.quarantineSelected.clear();
  state.quarantinePlan = null;
  state.technicalDetails = {};
  state.technicalDetailsLoading = "";
  state.technicalDetailsErrors = {};
  state.restoreHistory = [];
  state.auditError = "";
  state.lastAuditReport = null;
  state.structureListing = null;
  state.structureCurrent = "";
  state.structureSelectedPath = "";
  state.structureDirectories = [];
  state.structureError = "";
  state.structureNotice = "";
  state.manualOperations = [];
  closePlanModal();
  render();
  await Promise.all([
    loadRestoreHistory(),
    refreshCacheInfo(),
    refreshConflictDecisions(),
    refreshManualOperations(),
    ...(state.tab === "structure" ? [loadStructure("")] : []),
    refreshToolsContext(),
  ]);
  // Choosing a folder only selects it. Analysis starts from Scan CCs,
  // which analyzes everything at once.
}

async function scanFolder(preserveSelection = false, preserveNotice = false, { automaticAnalyses = true } = {}) {
  if (!state.folder || analysisReadsBusy() || state.auditBusy ||
      state.planning || state.executing || state.restoreBusy ||
      state.quarantineBusy || state.structureBusy || state.toolsBusy) return;

  const folder = state.folder;
  const runId = ++state.analysisRunId;
  const oldStatus = { ...state.analysisStatus };
  const oldDuplicates = state.duplicatesAnalysis;
  const oldConflicts = state.conflictsAnalysis;
  const previousSelection = new Set(state.selectedForPlan);
  const previousNotice = state.notice;
  const previousItems = state.items;
  const previousStats = state.stats;
  const previousSelectedId = state.selectedId;

  state.scanning = true;
  state.analysisStatus.manager = "running";
  state.operations.scan = null;
  void monitorOperation("scan");
  state.error = "";
  state.planError = "";
  state.plan = null;
  if (!preserveNotice) {
    state.notice = "";
    state.organizationReview = null;
    state.organizationCollisionItems = [];
  }
  closePlanModal();
  render();

  let scanSucceeded = false;
  try {
    await nextPaint();
    const result = await invoke("scan_packages", { folder, language: state.language });
    if (!analysisSessionMatches(folder, runId)) return;
    state.items = result.items || [];
    state.stats = result.stats || null;
    virtualViews.manager.items = null;

    const eligibleIds = new Set(
      state.items.filter(eligibleForPlan).map((item) => item.id)
    );

    state.selectedForPlan.clear();
    if (preserveSelection) {
      for (const id of previousSelection) {
        if (eligibleIds.has(id)) state.selectedForPlan.add(id);
      }
    } else {
      for (const id of eligibleIds) state.selectedForPlan.add(id);
    }

    state.selectedForCategorization = new Set(
      state.items.filter((item) =>
        state.selectedForCategorization.has(item.id) && needsCategorization(item))
        .map((item) => item.id));
    state.selectedId = visibleItems()[0]?.id || "";
    if (preserveNotice) state.notice = previousNotice;
    state.analysisStatus.manager = "completed";
    state.duplicatesAnalysis = null;
    state.conflictsAnalysis = null;
    state.duplicatesError = "";
    state.conflictsError = "";
    state.duplicatesNotice = "";
    state.conflictsNotice = "";
    state.duplicateSelectedId = "";
    state.conflictSelectedId = "";
    state.quarantineSelected.clear();
    state.quarantinePlan = null;
    closeDuplicateDetails();
    closeConflictDetails();
    state.analysisStatus.duplicates = automaticAnalyses ? "queued" : "not_run";
    state.analysisStatus.conflicts = automaticAnalyses ? "queued" : "not_run";
    scanSucceeded = true;
  } catch (error) {
    const message = String(error);
    if (message.includes("__S3CC_OPERATION_CANCELLED__")) {
      state.notice = t("cancelled");
      state.error = "";
      state.items = previousItems;
      state.stats = previousStats;
      state.selectedId = previousSelectedId;
      state.selectedForPlan = new Set(previousSelection);
      state.analysisStatus = oldStatus;
      state.duplicatesAnalysis = oldDuplicates;
      state.conflictsAnalysis = oldConflicts;
    } else {
      state.error = message;
      state.analysisStatus.manager = "failed";
      state.analysisStatus.duplicates = "not_run";
      state.analysisStatus.conflicts = "not_run";
      state.duplicatesAnalysis = null;
      state.conflictsAnalysis = null;
      state.items = [];
      state.stats = null;
      state.selectedForPlan.clear();
    }
  } finally {
    state.scanning = false;
    state.operations.scan = null;
    renderOperationProgress("scan");
    try { render(); } catch (_) {}
  }
  if (automaticAnalyses && scanSucceeded && analysisSessionMatches(folder, runId)) {
    void runAutomaticAnalyses(folder, runId);
  }
  if (scanSucceeded) {
    try { renderDashboard(); } catch (_) {}
  }
}

// Both analyses persist the same DBPF fingerprint cache. Never run them in parallel.
async function runAutomaticAnalyses(folder, runId) {
  if (!analysisSessionMatches(folder, runId)) return;
  if (state.analysisPipelineBusy && !state.duplicatesBusy &&
      !state.conflictsBusy && !state.scanning) {
    state.analysisPipelineBusy = false;
  }
  if (state.analysisPipelineBusy) return;
  state.analysisPipelineBusy = true;
  try {
    await analyzeDuplicates({ automated: true, folder, runId });
    if (analysisSessionMatches(folder, runId)) {
      await analyzeConflicts({ automated: true, folder, runId });
    }
  } finally {
    state.analysisPipelineBusy = false;
    if (analysisSessionMatches(folder, runId)) render();
  }
}

async function buildPlan() {
  if (
    !state.folder ||
    !state.selectedForPlan.size ||
    state.planning || analysisReadsBusy() ||
    state.structureBusy
  ) return;

  // If nothing changed since the last preview, reopening is instantaneous.
  if (state.plan && !state.planError) {
    openPlanModal();
    return;
  }

  state.planning = true;
  state.planError = "";
  state.notice = "";
  render();

  try {
    await nextPaint();
    state.plan = await invoke("build_organization_plan", {
      folder: state.folder,
      language: state.language,
      selectedPaths: [...state.selectedForPlan],
    });
  } catch (error) {
    state.plan = null;
    state.planError = String(error);
  } finally {
    state.planning = false;
    if (state.plan) {
      // Building a long preview list blocks the page; keep the popup up meanwhile.
      state.planRendering = true;
      renderBusyModal();
      await nextPaint();
      render();
      openPlanModal();
      state.planRendering = false;
      renderBusyModal();
    } else {
      render();
    }
  }
}

async function executeOrganization() {
  if (!planCanExecute(state.plan) || state.executing || state.structureBusy || analysisReadsBusy()) return;

  const completedPlan = state.plan;
  const completedStats = completedPlan?.stats || {};
  const collisionItems = (completedPlan?.items || []).filter((item) =>
    String(item.planStatus || "").includes("collision")
  );

  state.organizationReview = null;
  state.organizationCollisionItems = [];
  closeCollisionReview();

  state.executing = true;
  state.planError = "";
  el.confirmActionBtn.disabled = true;
  render();

  try {
    await nextPaint();
    const result = await invoke("execute_organization", {
      folder: state.folder,
      language: state.language,
      selectedPaths: [...state.selectedForPlan],
    });

    if (result.status === "COMPLETE" || result.status === "NO_CHANGES") {
      state.organizationReview = {
        moved: result.moved ?? 0,
        duplicates: completedStats.duplicateSkipped ?? 0,
        collisions:
          (completedStats.collisionSameContent ?? 0) +
          (completedStats.collisionDifferentContent ?? 0),
      };
      state.organizationCollisionItems = collisionItems;

      state.notice = result.status === "COMPLETE"
        ? `${t("executionComplete")}: ${result.moved}`
        : t("executionNoChanges");
    } else {
      state.planError = `${t("executionRolledBack")}: ${(result.errors || []).join(" ")}`;
    }

    state.pendingAction = "";
    el.confirmModal.classList.add("hidden");
    closePlanModal();
  } catch (error) {
    state.planError = String(error);
  } finally {
    state.executing = false;
    el.confirmActionBtn.disabled = false;
    render();
  }

  if (!state.planError) {
    // Rescan and land on the pending list: packages that just reached
    // their destination are recognized as already organized and leave
    // this list instead of coming back preselected.
    state.status = "pending";
    state.managerSelectionAnchorId = "";
    persistPreferences();
    await scanFolder(false, true);
    await refreshRestoreHistories();
  }
}

async function chooseManifest() {
  const selected = await open({
    multiple: false,
    directory: false,
    title: t("chooseManifest"),
    filters: [{ name: "S3CC Manager", extensions: ["txt"] }],
  });
  if (!selected || Array.isArray(selected)) return;

  state.restoreManifest = selected;
  state.restorePlan = null;
  state.restorePreviewOpen = false;
  state.restoreError = "";
  state.restoreNotice = "";
  render();
}

async function previewRestore({ openPreview = false } = {}) {
  if (!state.restoreManifest || state.restoreBusy || state.structureBusy) return;

  state.restoreBusy = true;
  state.restoreError = "";
  state.restoreNotice = "";
  state.restorePlan = null;
  render();

  try {
    state.restorePlan = await invoke("preview_restore", {
      manifestPath: state.restoreManifest,
      currentLanguage: state.language,
      expectedRoot: state.folder || null,
    });
    if (openPreview) state.restorePreviewOpen = true;
  } catch (error) {
    state.restorePreviewOpen = false;
    state.restoreError = String(error);
  } finally {
    state.restoreBusy = false;
    render();
  }
}

async function executeRestore() {
  if (!state.restorePlan?.canExecute || state.restoreBusy || state.structureBusy || analysisReadsBusy()) return;

  state.restoreBusy = true;
  state.restoreError = "";
  el.confirmActionBtn.disabled = true;
  render();

  try {
    const result = await invoke("execute_restore", {
      manifestPath: state.restoreManifest,
      currentLanguage: state.language,
      expectedRoot: state.folder || null,
    });

    if (result.status === "RESTORED") {
      state.restoreNotice =
        `${t("restoreComplete")}: ${result.restored} + ${result.newFilesRelocated} ${t("newFiles")}`;
    } else {
      state.restoreError =
        `${t("executionRolledBack")}: ${(result.errors || []).join(" ")}`;
    }

    state.pendingAction = "";
    el.confirmModal.classList.add("hidden");
  } catch (error) {
    state.restoreError = String(error);
  } finally {
    state.restoreBusy = false;
    el.confirmActionBtn.disabled = false;
    render();
  }

  if (!state.restoreError) {
    await previewRestore();
    if (state.restorePlan) state.restoreNotice = t("restoreComplete");
    await refreshRestoreHistories();
    render();
  }
}

async function analyzeDuplicates({ automated = false, folder = state.folder, runId = state.analysisRunId } = {}) {
  if (!folder || !analysisSessionMatches(folder, runId) ||
      state.duplicatesBusy || state.conflictsBusy || state.scanning ||
      (!automated && state.analysisPipelineBusy) ||
      state.auditBusy || state.structureBusy || state.toolsBusy) return;
  const previousAnalysis = state.duplicatesAnalysis;
  const previousSelectedId = state.duplicateSelectedId;
  state.duplicatesBusy = true;
  state.analysisStatus.duplicates = "running";
  state.duplicatesNotice = "";
  state.duplicatesError = "";
  state.duplicatesAnalysis = null;
  state.duplicateSelectedId = "";
  state.operations.duplicates = null;
  void monitorOperation("duplicates");
  render();
  try {
    const result = await invoke("analyze_duplicates", { folder });
    if (!analysisSessionMatches(folder, runId)) return;
    state.duplicatesAnalysis = result;
    state.analysisStatus.duplicates = "completed";
    state.quarantineSelected.clear();
    state.quarantinePlan = null;
    state.duplicateSelectedId = flattenedDuplicateFindings()[0]?.id || "";
  } catch (e) {
    if (!analysisSessionMatches(folder, runId)) return;
    const message = String(e);
    state.duplicatesAnalysis = previousAnalysis;
    state.duplicateSelectedId = previousSelectedId;
    if (message.includes("__S3CC_OPERATION_CANCELLED__")) {
      state.duplicatesNotice = t("cancelled");
      state.analysisStatus.duplicates = "cancelled";
    } else {
      state.duplicatesError = message;
      state.analysisStatus.duplicates = "failed";
    }
  } finally {
    state.duplicatesBusy = false;
    state.operations.duplicates = null;
    if (analysisSessionMatches(folder, runId)) {
      render();
      renderOperationProgress("duplicates");
      await refreshCacheInfo();
    }
  }
}

async function analyzeConflicts({ automated = false, folder = state.folder, runId = state.analysisRunId } = {}) {
  if (!folder || !analysisSessionMatches(folder, runId) ||
      state.conflictsBusy || state.duplicatesBusy || state.scanning ||
      (!automated && state.analysisPipelineBusy) ||
      state.auditBusy || state.structureBusy || state.toolsBusy) return;
  const previousAnalysis = state.conflictsAnalysis;
  const previousSelectedId = state.conflictSelectedId;
  state.conflictsBusy = true;
  state.analysisStatus.conflicts = "running";
  state.conflictsNotice = "";
  state.conflictsError = "";
  state.conflictsAnalysis = null;
  state.conflictSelectedId = "";
  state.operations.conflicts = null;
  void monitorOperation("conflicts");
  render();
  try {
    const result = await invoke("analyze_conflicts", { folder });
    if (!analysisSessionMatches(folder, runId)) return;
    state.conflictsAnalysis = result;
    state.analysisStatus.conflicts = "completed";
    state.conflictMarks = {};
    state.conflictSelectedId = result?.findings?.[0]?.id || "";
  } catch (e) {
    if (!analysisSessionMatches(folder, runId)) return;
    const message = String(e);
    state.conflictsAnalysis = previousAnalysis;
    state.conflictSelectedId = previousSelectedId;
    if (message.includes("__S3CC_OPERATION_CANCELLED__")) {
      state.conflictsNotice = t("cancelled");
      state.analysisStatus.conflicts = "cancelled";
    } else {
      state.conflictsError = message;
      state.analysisStatus.conflicts = "failed";
    }
  } finally {
    state.conflictsBusy = false;
    state.operations.conflicts = null;
    if (analysisSessionMatches(folder, runId)) {
      render();
      renderOperationProgress("conflicts");
      await refreshCacheInfo();
    }
  }
}

function selectAllVisible() {
  for (const item of visibleItems()) {
    // Uncategorized views select only the manual queue; All / To organize
    // and the other views keep Preview Plan-only Select All semantics.
    if (manualPrimaryView()) {
      if (needsCategorization(item)) state.selectedForCategorization.add(item.id);
    } else if (eligibleForPlan(item)) {
      state.selectedForPlan.add(item.id);
    }
  }
  state.plan = null;
  state.planError = "";
  renderResults(true);
}

function selectNoneVisible() {
  for (const item of visibleItems()) {
    state.selectedForPlan.delete(item.id);
    state.selectedForCategorization.delete(item.id);
  }
  state.plan = null;
  state.planError = "";
  renderResults(true);
}

for (const button of el.tabs) {
  button.addEventListener("click", () => {
    if (state.tab === button.dataset.tab) return;
    state.tab = button.dataset.tab || "manager";
    persistPreferences();
    if (state.tab === "dashboard" && state.folder && state.stats &&
        (state.analysisStatus.duplicates !== "completed" ||
         state.analysisStatus.conflicts !== "completed")) {
      void runAutomaticAnalyses(state.folder, state.analysisRunId);
    }
    try { render(); } catch (_) {}
    if (state.tab === "restore" && state.folder) void refreshRestoreHistories();
    if (state.tab === "structure" && state.folder && !state.structureListing) {
      void loadStructure(state.structureCurrent || "");
    }
    if (state.tab === "tools" && state.folder) {
      void refreshToolsContext();
    }
    if (state.tab === "catalog") {
      // Hidden/heavy module: load only when the Catalog is first opened.
      void import("./cc-catalog.js");
    }
  });
}

el.languageButton.addEventListener("click", (event) => {
  event.stopPropagation();
  state.isStatusFilterOpen = false;
  el.languageMenu?.classList.toggle("hidden");
  renderLanguage();
});

for (const button of el.languageMenuItems) {
  button.addEventListener("click", async (event) => {
    event.stopPropagation();
    const nextLanguage = button.dataset.lang;
    if (!LANGUAGE_ORDER.includes(nextLanguage)) return;

    el.languageMenu?.classList.add("hidden");
    state.isStatusFilterOpen = false;
    if (nextLanguage === state.language) {
      renderLanguage();
      return;
    }

    state.language = nextLanguage;
    localStorage.setItem("s3cc-manager-language", state.language);
    persistPreferences();
    render();

    if (state.folder && state.stats) await scanFolder(true);
    if (state.restoreManifest && state.restorePlan) await previewRestore();
  });
}

document.addEventListener("click", (event) => {
  let changed = false;

  if (!event.target.closest("#lang-dropdown") && !el.languageMenu?.classList.contains("hidden")) {
    el.languageMenu?.classList.add("hidden");
    changed = true;
  }

  if (
    state.isStatusFilterOpen &&
    !el.statusFilterDropdown?.contains(event.target)
  ) {
    state.isStatusFilterOpen = false;
    changed = true;
  }

  if (changed) {
    renderLanguage();
    renderStatusFilter();
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (!el.categorizationModal.classList.contains("hidden")) {
    closeCategorizationModal();
    return;
  }
  if (!el.loadOrderModal.classList.contains("hidden")) {
    closeLoadOrderModal();
    return;
  }
  if (!el.healthModal.classList.contains("hidden")) {
    closeHealthModal();
    return;
  }
  if (!el.duplicateDetailsModal.classList.contains("hidden")) {
    closeDuplicateDetails();
    return;
  }
  if (!el.conflictDetailsModal.classList.contains("hidden")) {
    closeConflictDetails();
    return;
  }
  if (!el.collisionReviewModal.classList.contains("hidden")) {
    closeCollisionReview();
    return;
  }
  if (state.isStatusFilterOpen) {
    state.isStatusFilterOpen = false;
    renderStatusFilter();
    return;
  }
  if (!el.protectedFoldersModal.classList.contains("hidden")) closeProtectedFoldersModal();
  else if (!el.structureModal.classList.contains("hidden")) closeStructureModal();
  else if (!el.confirmModal.classList.contains("hidden")) closeConfirm();
  else if (!el.restorePreviewModal.classList.contains("hidden")) closeRestorePreview();
  else if (!el.planModal.classList.contains("hidden")) closePlanModal();
});


el.chooseFolderBtn.addEventListener("click", chooseFolder);
el.scanCancelBtn.addEventListener("click", () => cancelAnalysis("scan"));
el.duplicatesCancelBtn.addEventListener("click", () => cancelAnalysis("duplicates"));
el.conflictsCancelBtn.addEventListener("click", () => cancelAnalysis("conflicts"));
el.openCacheBtn.addEventListener("click", () => openDirectorySafe(state.cacheInfo?.path));
el.clearCacheBtn.addEventListener("click", () => openConfirm("clear_cache"));
el.structureUpBtn.addEventListener("click", () => {
  const parent = state.structureListing?.parentRelativePath;
  if (parent != null) loadStructure(parent);
});
el.structureRefreshBtn.addEventListener("click", () =>
  loadStructure(state.structureCurrent || "")
);
el.structureCreateBtn.addEventListener("click", () => openStructureModal("create"));
el.structureMoveBtn.addEventListener("click", () => openStructureModal("move"));
el.structureRenameBtn.addEventListener("click", () => openStructureModal("rename"));
el.structureUndoBtn.addEventListener("click", undoManualOperation);
el.structureModalCancelBtn.addEventListener("click", closeStructureModal);
el.structureModalActionBtn.addEventListener("click", executeStructureAction);
el.structureModal.addEventListener("click", (event) => {
  if (event.target === el.structureModal) closeStructureModal();
});
for (const button of el.toolsSubtabs) {
  button.addEventListener("click", () => {
    if (state.toolsTab === button.dataset.toolsTab) return;
    state.toolsTab = button.dataset.toolsTab || "profiles";
    renderTools();
    if (state.toolsTab === "snapshots") refreshSnapshots();
  });
}
el.toolsReadOnly.addEventListener("change", toggleReadOnly);
el.toolsSaveProfile.addEventListener("click", saveActiveProfile);
el.protectedFoldersManageBtn?.addEventListener("click", openProtectedFoldersModal);
el.organizeSelectVisible?.addEventListener("change", () => {
  if (el.organizeSelectVisible.checked) selectAllVisible(); else selectNoneVisible();
});
el.protectedFoldersCloseFooterBtn?.addEventListener("click", closeProtectedFoldersModal);
el.protectedFoldersModal?.addEventListener("click", (event) => {
  if (event.target === el.protectedFoldersModal) closeProtectedFoldersModal();
});
el.toolsChooseProtected?.addEventListener("click", chooseProtectedFolder);
el.ruleDestinationExisting?.addEventListener("click", () => {
  ruleDestinationMode = "existing";
  updateRuleDestinationUI();
  el.ruleDestination.focus();
});
el.ruleDestinationNew?.addEventListener("click", () => {
  ruleDestinationMode = "new";
  updateRuleDestinationUI();
  el.ruleDestination.focus();
});
el.ruleFromPackageDestinationExisting?.addEventListener("click", () => {
  ruleFromPackageDestinationMode = "existing";
  updateRuleFromPackageDestinationUI();
  el.ruleFromPackageDestination.focus();
});
el.ruleFromPackageDestinationNew?.addEventListener("click", () => {
  ruleFromPackageDestinationMode = "new";
  updateRuleFromPackageDestinationUI();
  el.ruleFromPackageDestination.focus();
});
el.ruleFromPackageDestination?.addEventListener(
  "input", updateRuleFromPackageDestinationUI);
el.toolsAddRule.addEventListener("click", addCustomRule);
el.toolsCancelRuleEdit.addEventListener("click", clearRuleForm);
el.ruleCategory.addEventListener("change", () => {
  populateRuleSelects();
  renderRulePreview();
});
for (const input of [el.ruleSubcategory, el.ruleDetected, el.ruleNameContains,
  el.rulePathContains, el.ruleDestination]) {
  input.addEventListener("input", renderRulePreview);
  input.addEventListener("change", renderRulePreview);
}
el.toolsHealthRun.addEventListener("click", analyzeHealth);
el.dashboardLoadingBtn?.addEventListener("click", openHealthModal);
el.healthModalCloseBtn?.addEventListener("click", closeHealthModal);
el.healthModal?.addEventListener("click", (event) => {
  if (event.target === el.healthModal) closeHealthModal();
});
el.toolsLoadOrderBtn?.addEventListener("click", openLoadOrderModal);
el.loadOrderCloseFooterBtn?.addEventListener("click", closeLoadOrderModal);
el.loadOrderModal?.addEventListener("click", (event) => {
  if (event.target === el.loadOrderModal) closeLoadOrderModal();
});
el.loadOrderSearch?.addEventListener("input", debounce(refreshLoadOrderList));
el.loadOrderStatusFilter?.addEventListener("change", refreshLoadOrderList);
el.loadOrderPriorityFilter?.addEventListener("change", refreshLoadOrderList);
el.loadOrderList?.addEventListener("scroll", scheduleLoadOrderRows, { passive: true });
if (el.loadOrderList) {
  el.loadOrderList.tabIndex = 0;
  el.loadOrderList.setAttribute("role", "list");
  el.loadOrderList.setAttribute("aria-label", t("loadOrderTitle"));
  el.loadOrderList.addEventListener("keydown", (event) => {
    const page = Math.max(LOAD_ORDER_ROW_STRIDE,
      el.loadOrderList.clientHeight - LOAD_ORDER_ROW_STRIDE);
    const max = Math.max(0,
      el.loadOrderList.scrollHeight - el.loadOrderList.clientHeight);
    const targets = {
      PageDown: el.loadOrderList.scrollTop + page,
      PageUp: el.loadOrderList.scrollTop - page,
      Home: 0,
      End: max,
    };
    if (!(event.key in targets)) return;
    event.preventDefault();
    el.loadOrderList.scrollTop = Math.min(max, Math.max(0, targets[event.key]));
    scheduleLoadOrderRows();
  });
}
el.toolsTechSearch.addEventListener("click", runTechnicalSearch);
el.toolsExportTxt.addEventListener("click", () => exportTechnicalSelection("txt"));
el.toolsExportCsv.addEventListener("click", () => exportTechnicalSelection("csv"));
el.toolsExportJson.addEventListener("click", () => exportTechnicalSelection("json"));
el.toolsComparePackages.addEventListener("click", comparePackagesTool);
el.toolsDependencies.addEventListener("click", analyzeDependenciesTool);
el.snapshotCreate?.addEventListener("click", createSnapshot);
el.meshAnalyze?.addEventListener("click", analyzeMeshesTool);
el.meshSort?.addEventListener("change", () => {
  state.meshSort = el.meshSort.value || "weight";
  renderMeshAnalyzer();
});
el.snapshotRefresh?.addEventListener("click", refreshSnapshots);
el.snapshotCompareRoots?.addEventListener("click", compareModsRoots);
el.inboxChoose?.addEventListener("click", chooseInboxFolder);
el.inboxAnalyze?.addEventListener("click", analyzeInbox);
el.inboxPreview?.addEventListener("click", previewInboxImport);
el.inboxImport?.addEventListener("click", executeInboxImport);

el.scanBtn.addEventListener("click", () => scanFolder(false));
el.clearListBtn.addEventListener("click", clearLoadedLibrary);
el.planBtn.addEventListener("click", buildPlan);
el.categorizationQueueBtn?.addEventListener("click", () => {
  state.status = "needs_categorization";
  persistPreferences();
  renderStatusFilter();
  renderResults(true);
});
el.categorizeSelectedBtn?.addEventListener("click", () => {
  openCategorizationModal(categorizationQueueItems()
    .filter((item) => state.selectedForCategorization.has(item.id)));
});
el.clearManualCategorizationBtn?.addEventListener("click", () => {
  const items = existingManualItems((state.items || []).filter((item) =>
    state.selectedForPlan.has(item.id)
    || state.selectedForCategorization.has(item.id)));
  void applyManualCategorization(items, "");
});
el.categorizationCancelBtn?.addEventListener("click", closeCategorizationModal);
el.categorizationApplyBtn?.addEventListener("click", () => void reviewManualMove());
el.categorizationConfirmBtn?.addEventListener("click", () => void confirmManualMove());
el.categorizationClearBtn?.addEventListener("click", () => {
  void applyManualCategorization(existingManualItems(state.categorizationItems), "");
});
el.categorizationModal?.addEventListener("click", (event) => {
  if (event.target === el.categorizationModal) closeCategorizationModal();
});
el.categorizationDestinationExisting?.addEventListener("click", () => {
  setCategorizationDestinationMode("existing", { focus: true });
});
el.categorizationDestinationNew?.addEventListener("click", () => {
  setCategorizationDestinationMode("new", { focus: true });
});
el.categorizationDestination?.addEventListener("input", () => {
  categorizationActiveChoice = -1;
  updateCategorizationPicker();
});
el.categorizationDestination?.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    // If the tree has an active row different from the typed value, Enter
    // selects it; otherwise Enter reviews/confirms as before.
    const activeKey = categorizationDestinationPicker?.activeKey || "";
    const typedKey = normalizeDestinationPath(
      normalizeManualDestination(el.categorizationDestination.value) || "");
    if (categorizationDestinationMode === "existing"
        && activeKey && activeKey !== typedKey
        && categorizationDestinationPicker?.queryDirty) {
      event.preventDefault();
      const { visible } = categorizationDestinationPicker.visibleNodes();
      const node = visible.find((candidate) => candidate.key === activeKey);
      if (node) categorizationDestinationPicker.select(node);
      return;
    }
    event.preventDefault();
    if (!el.categorizationConfirmBtn.classList.contains("hidden")) {
      void confirmManualMove();
    } else {
      void reviewManualMove();
    }
  }
});
el.packageList.addEventListener("scroll", scheduleManagerVirtualRows, { passive: true });
el.structureList?.addEventListener("scroll", () => {
  structureListCache.scrollTop = el.structureList.scrollTop;
}, { passive: true });
el.dashboardList?.addEventListener("scroll", () => {
  dashboardRenderCache.scrollTop = el.dashboardList.scrollTop;
}, { passive: true });
el.duplicatesList.addEventListener("scroll", scheduleDuplicateVirtualRows, { passive: true });
el.conflictsList.addEventListener("scroll", scheduleConflictVirtualRows, { passive: true });
el.planCloseFooterBtn.addEventListener("click", closePlanModal);
el.planReviewCleanupBtn?.addEventListener("click", () => {
  closePlanModal();
  state.tab = "dashboard";
  state.dashboardFilter = "collision";
  persistPreferences();
  render();
});
el.planExecuteBtn.addEventListener("click", () => openConfirm("organize"));
el.reviewDuplicatesBtn.addEventListener("click", async () => {
  // Duplicates are reviewed in the Dashboard (the old tab was merged into it).
  state.tab = "dashboard";
  state.dashboardFilter = "duplicate";
  persistPreferences();
  render();
  // The Manager pipeline has already populated this tab; navigation does not reanalyze.
});
el.reviewCollisionsBtn.addEventListener("click", openCollisionReview);
el.duplicateDetailsCloseFooterBtn.addEventListener("click", closeDuplicateDetails);
el.duplicateDetailsModal.addEventListener("click", (event) => {
  if (event.target === el.duplicateDetailsModal) closeDuplicateDetails();
});
el.conflictDetailsCloseFooterBtn.addEventListener("click", closeConflictDetails);
el.conflictDetailsModal.addEventListener("click", (event) => {
  if (event.target === el.conflictDetailsModal) closeConflictDetails();
});
el.collisionReviewCloseFooterBtn.addEventListener("click", closeCollisionReview);
el.collisionReviewModal.addEventListener("click", (event) => {
  if (event.target === el.collisionReviewModal) closeCollisionReview();
});

el.planModal.addEventListener("click", (event) => {
  if (event.target === el.planModal) closePlanModal();
});

el.analyzeDuplicatesBtn.addEventListener("click", () => void analyzeDuplicates());
el.analyzeConflictsBtn.addEventListener("click", () => void analyzeConflicts());
el.clearDuplicatesBtn.addEventListener("click", clearDuplicatesList);
el.clearConflictsBtn.addEventListener("click", clearConflictsList);
el.exportDuplicatesBtn.addEventListener("click", exportAuditReport);
el.exportConflictsBtn.addEventListener("click", exportAuditReport);
const applyConflictSearch = debounce((value) => {
  state.conflictsSearch = value;
  persistPreferences();
  renderConflicts();
});
el.conflictsSearch.addEventListener("input", (event) => {
  applyConflictSearch(event.currentTarget.value);
});
el.conflictsFilter.addEventListener("change", (event) => {
  state.conflictsFilter = event.currentTarget.value;
  persistPreferences();
  renderConflicts();
});
const applyDuplicateSearch = debounce((value) => {
  state.duplicatesSearch = value;
  persistPreferences();
  renderDuplicates();
});
el.duplicatesSearch.addEventListener("input", (event) => {
  applyDuplicateSearch(event.currentTarget.value);
});
el.duplicatesFilter.addEventListener("change", (event) => {
  state.duplicatesFilter = event.currentTarget.value;
  persistPreferences();
  renderDuplicates();
});

el.chooseManifestBtn.addEventListener("click", chooseManifest);
el.previewRestoreBtn.addEventListener("click", () => void previewRestore({ openPreview: true }));
el.restorePreviewCloseFooterBtn.addEventListener("click", closeRestorePreview);
el.restorePreviewModal.addEventListener("click", (event) => {
  if (event.target === el.restorePreviewModal) closeRestorePreview();
});
el.executeRestoreBtn.addEventListener("click", () => openConfirm("restore"));

el.confirmCancelBtn.addEventListener("click", closeConfirm);
el.confirmActionBtn.addEventListener("click", async () => {
  if (state.pendingAction === "organize") await executeOrganization();
  else if (state.pendingAction === "restore") await executeRestore();
  else if (state.pendingAction === "quarantine") await executeQuarantine();
  else if (state.pendingAction === "conflict_correction") await executeConflictCorrection();
  else if (state.pendingAction === "reorganize") await reorganizeAfterCleanup();
  else if (state.pendingAction === "restore_quarantine") {
    const item = state.pendingQuarantineItem;
    state.pendingAction = ""; state.pendingQuarantineItem = null;
    el.confirmModal.classList.add("hidden");
    el.confirmModal.setAttribute("aria-hidden", "true");
    if (item) await restoreQuarantineFromHistory(item);
  } else if (state.pendingAction === "recover_quarantine") {
    const item = state.pendingQuarantineItem;
    state.pendingAction = ""; state.pendingQuarantineItem = null;
    el.confirmModal.classList.add("hidden");
    el.confirmModal.setAttribute("aria-hidden", "true");
    if (item) await recoverQuarantineFromHistory(item);
  } else if (state.pendingAction === "delete_restore_history_record") {
    const item = state.pendingRestoreHistoryItem;
    el.confirmModal.classList.add("hidden");
    el.confirmModal.setAttribute("aria-hidden", "true");
    if (item) await deleteRestoreHistoryRecord(item);
    state.pendingAction = "";
    state.pendingRestoreHistoryItem = null;
    render();
  } else if (state.pendingAction === "delete_quarantine_history_record") {
    const item = state.pendingQuarantineItem;
    el.confirmModal.classList.add("hidden");
    el.confirmModal.setAttribute("aria-hidden", "true");
    if (item) await deleteQuarantineHistoryRecord(item);
    state.pendingAction = "";
    state.pendingQuarantineItem = null;
    render();
  } else if (state.pendingAction === "delete_rule") {
    const item = state.pendingRuleItem;
    state.pendingAction = "";
    state.pendingRuleItem = null;
    el.confirmModal.classList.add("hidden");
    el.confirmModal.setAttribute("aria-hidden", "true");
    const profile = activeWorkspaceProfile();
    if (item && profile) {
      profile.rules = profile.rules.filter((rule) => rule.id !== item.id);
      if (state.editingRuleId === item.id) clearRuleForm();
      await persistWorkspaceStore();
    }
  } else if (state.pendingAction === "clear_cache") {
    await clearAnalysisCache();
    state.pendingAction = "";
    el.confirmModal.classList.add("hidden");
    render();
  } else if (state.pendingAction === "remove_empty_folder") {
    state.toolsBusy = true;
    state.healthMessage = "";
    state.healthMessageError = false;
    try {
      await invoke("remove_empty_folder", {
        folder: state.folder,
        relativePath: state.pendingEmptyFolder,
      });
      dropEmptyFoldersFromReport([state.pendingEmptyFolder]);
      state.healthMessage = t("healthEmptyRemoved").replace("{count}", "1");
      try {
        state.healthReport = await invoke("analyze_mods_health", { folder: state.folder });
      } catch { /* keep the local update; the folder is already gone */ }
      state.toolsNotice = t("structureComplete");
      await refreshOperationHistory();
    } catch (error) {
      state.toolsError = String(error);
      state.healthMessage = String(error);
      state.healthMessageError = true;
    } finally {
      state.toolsBusy = false;
      state.pendingEmptyFolder = "";
      state.pendingAction = "";
      el.confirmModal.classList.add("hidden");
      render();
    }
  } else if (state.pendingAction === "remove_empty_folders") {
    state.toolsBusy = true;
    state.healthMessage = "";
    state.healthMessageError = false;
    try {
      const result = await invoke("remove_empty_folders", {
        folder: state.folder,
        relativePaths: state.pendingEmptyFolders || [],
      });
      const removedPaths = result?.removedPaths?.length
        ? result.removedPaths
        : (result?.removed ? state.pendingEmptyFolders : []);
      dropEmptyFoldersFromReport(removedPaths);
      state.healthMessage = result?.removed
        ? t("healthEmptyRemoved").replace("{count}", String(result.removed))
        : t("healthEmptyNoneRemoved");
      state.healthMessageError = !result?.removed;
      try {
        state.healthReport = await invoke("analyze_mods_health", { folder: state.folder });
      } catch { /* keep the local update; removed folders are already gone */ }
      state.toolsNotice = t("structureComplete");
      await refreshOperationHistory();
    } catch (error) {
      state.toolsError = String(error);
      state.healthMessage = String(error);
      state.healthMessageError = true;
    } finally {
      state.toolsBusy = false;
      state.pendingEmptyFolders = [];
      state.pendingAction = "";
      el.confirmModal.classList.add("hidden");
      render();
    }
  } else if (state.pendingAction === "add_resource_cfg_folder" || state.pendingAction === "move_uncovered_folder") {
    const fix = state.pendingHealthFix;
    const moved = state.pendingAction === "move_uncovered_folder";
    state.toolsBusy = true;
    try {
      await invoke(moved ? "move_uncovered_folder" : "add_resource_cfg_folder", {
        folder: state.folder,
        topFolder: fix?.group?.folder || "",
      });
      state.healthReport = await invoke("analyze_mods_health", { folder: state.folder });
      state.dashboardHealthFor = state.items;
      if (state.conflictsAnalysis) {
        try { state.conflictsAnalysis = await invoke("analyze_conflicts", { folder: state.folder }); }
        catch { state.conflictsAnalysis = null; }
      }
      state.toolsNotice = t("structureComplete");
      await refreshOperationHistory();
      if (moved) { state.toolsBusy = false; await scanFolder(true, true); }
    } catch (error) {
      state.toolsError = String(error);
      state.dashboardNotice = String(error);
    } finally {
      state.toolsBusy = false;
      state.pendingHealthFix = null;
      state.pendingAction = "";
      el.confirmModal.classList.add("hidden");
      render();
    }
  } else if (state.pendingAction === "move_content_patch") {
    const entry = state.pendingContentPatch;
    state.toolsBusy = true;
    try {
      await invoke("move_content_patch", {
        folder: state.folder,
        sourcePath: entry?.path || "",
        replaceExisting: !!entry?.destinationExists,
      });
      state.toolsNotice = t("contentPatchMovedNotice");
      state.dashboardNotice = t("contentPatchMovedNotice");
      await refreshOperationHistory();
      state.toolsBusy = false;
      await scanFolder(true, true);
    } catch (error) {
      state.toolsError = String(error);
      state.dashboardNotice = String(error);
    } finally {
      state.toolsBusy = false;
      state.pendingContentPatch = null;
      state.pendingAction = "";
      el.confirmModal.classList.add("hidden");
      render();
    }
  }
});

el.confirmModal.addEventListener("click", (event) => {
  if (event.target === el.confirmModal) closeConfirm();
});

const applyManagerSearch = debounce((value) => {
  state.search = value;
  persistPreferences();
  renderResults();
});
el.searchInput.addEventListener("input", (event) => {
  applyManagerSearch(event.currentTarget.value);
});

el.statusFilterToggleBtn.addEventListener("click", (event) => {
  event.stopPropagation();
  state.isStatusFilterOpen = !state.isStatusFilterOpen;
  el.languageMenu?.classList.add("hidden");
  renderStatusFilter();
});

el.searchInput.value = state.search;
el.duplicatesSearch.value = state.duplicatesSearch;
el.conflictsSearch.value = state.conflictsSearch;

// Render the Manager immediately. Hidden Structure data must not hold the
// shared folder picker and Scan CCs buttons disabled during startup.
render();

if (state.folder) {
  void loadRestoreHistory();
  void refreshCacheInfo();
  void refreshConflictDecisions();
  void refreshManualOperations();
  // Structure is loaded on demand when that page is actually opened.
  if (state.tab === "structure") void loadStructure("");
  void refreshToolsContext();
}

/* ---------- Dashboard: every package in one list, colored by state ---------- */
const DASHBOARD_STATES = [
  ["conflict", "dashboardStateConflict"],
  ["duplicate", "dashboardStateDuplicate"],
  ["collision", "dashboardStateCollision"],
  ["unreadable", "dashboardStateUnreadable"],
  ["store", "dashboardStateStore"],
  ["not_loaded", "dashboardStateNotLoaded"],
  ["review", "dashboardStateReview"],
];
let dashboardMemo = { key: null, entries: [] };

function dashboardPathKey(path) {
  return String(path || "").replace(/\\/g, "/").toLocaleLowerCase();
}

// Destination name collisions: a classified package whose destination folder
// already holds a different file with the same name. Not a content duplicate,
// so Duplicates never shows it; Cleanup surfaces it as its own state.
function destinationCollisionPaths() {
  const byRelative = new Map();
  for (const item of state.items || []) {
    byRelative.set(dashboardPathKey(item.relativePath), item);
  }
  const paths = new Set();
  for (const item of state.items || []) {
    if (!item.destinationPath || item.alreadyOrganized) continue;
    const target = dashboardPathKey(`${item.destinationPath}\\${item.name}`);
    if (target === dashboardPathKey(item.relativePath)) continue;
    const occupant = byRelative.get(target);
    if (occupant && occupant.path !== item.path) {
      paths.add(dashboardPathKey(item.path));
      paths.add(dashboardPathKey(occupant.path));
    }
  }
  return paths;
}

function dashboardEntries() {
  // Conflict marks are edited in place, so their content is part of the key.
  const marksKey = JSON.stringify([state.conflictMarks || {}, state.persistentConflictMarks || {}]);
  const key = [state.items, state.duplicatesAnalysis, state.conflictsAnalysis, state.healthReport, marksKey];
  if (dashboardMemo.key && key.every((value, index) => value === dashboardMemo.key[index])) {
    return dashboardMemo.entries;
  }
  const marks = new Map();
  const add = (path, mark) => {
    const k = dashboardPathKey(path);
    if (!k) return;
    if (!marks.has(k)) marks.set(k, new Set());
    marks.get(k).add(mark);
  };
  for (const group of state.duplicatesAnalysis?.groups || []) {
    if (group.kind !== "exact_duplicate" && group.kind !== "content_duplicate") continue;
    for (const member of group.members || []) add(member.path, "duplicate");
  }
  for (const finding of state.conflictsAnalysis?.findings || []) {
    if (finding.kind === "shared_identical") continue;
    // Same-family coexistence is informational, never a Cleanup conflict.
    if (finding.kind === "script_family_coexistence") continue;
    // Store family coexistence is informational, never a Cleanup conflict.
    if (finding.kind === "store_family_coexistence") continue;
    // Weak pure-script evidence (same class touched) stays in Conflicts for
    // review without coloring the package as conflicted in Cleanup.
    if (finding.kind === "script_touch_conflict" && (finding.scriptRiskScore || 0) < 60) continue;
    if (typeof isInactiveConflictFinding === "function" && isInactiveConflictFinding(finding)) continue;
    const sessionMark = typeof effectiveConflictMark === "function" ? effectiveConflictMark(finding) : "";
    if (sessionMark === "intentional" || sessionMark === "ignored") continue;
    add(finding.left?.path, "conflict");
    add(finding.right?.path, "conflict");
  }
  for (const entry of state.healthReport?.coverage || []) {
    if (!entry.covered) add(entry.path, "not_loaded");
  }
  for (const path of destinationCollisionPaths()) add(path, "collision");
  const entries = (state.items || []).map((item) => {
    const states = new Set(marks.get(dashboardPathKey(item.path)) || []);
    if (item.status === "invalid") {
      states.add(item.contentSource === "the_sims_3_store" ? "store" : "unreadable");
    }
    if (item.status === "needs_review") states.add("review");
    const ordered = DASHBOARD_STATES.map(([id]) => id).filter((id) => states.has(id));
    return { item, states: ordered, primary: ordered[0] || "ok" };
  });
  dashboardMemo = { key, entries };
  return entries;
}

function dashboardDuplicateGroups() {
  return (state.duplicatesAnalysis?.groups || []).filter(
    (group) => group.kind === "exact_duplicate" || group.kind === "content_duplicate"
  );
}

// One copy of every duplicate group stays: the first by folder path.
function dashboardExtraCopies() {
  const extras = [];
  for (const group of dashboardDuplicateGroups()) {
    const members = [...(group.members || [])].sort((a, b) =>
      String(a.relativePath || "").localeCompare(String(b.relativePath || ""))
    );
    const keep = duplicateGroupKeeper(group).keep || members[0];
    for (const member of members) if (member !== keep) extras.push(member.path);
  }
  return extras;
}

const DASHBOARD_ORDER = [...DASHBOARD_STATES.map(([id]) => id), "ok"];

function visibleDashboardEntries() {
  const search = state.dashboardSearch.trim().toLocaleLowerCase();
  // Most urgent state first; copies with the same name end up next to each other.
  return dashboardEntries().filter(({ item, states }) => {
    if (state.dashboardFilter === "problems" && !states.length) return false;
    if (!["problems", "all"].includes(state.dashboardFilter) && !states.includes(state.dashboardFilter)) return false;
    if (!search) return true;
    return `${item.name} ${item.relativePath} ${item.category || ""}`.toLocaleLowerCase().includes(search);
  }).sort((a, b) =>
    DASHBOARD_ORDER.indexOf(a.primary) - DASHBOARD_ORDER.indexOf(b.primary) ||
    String(a.item.name).localeCompare(String(b.item.name)) ||
    String(a.item.relativePath).localeCompare(String(b.item.relativePath))
  );
}

async function ensureDashboardHealth() {
  // Resource.cfg coverage is cheap; load it once per scan for the dashboard.
  if (!state.folder || !state.items?.length || state.dashboardHealthFor === state.items) return;
  state.dashboardHealthFor = state.items;
  try {
    state.healthReport = await invoke("analyze_mods_health", { folder: state.folder });
  } catch (error) {
    state.dashboardNotice = String(error);
  }
  if (state.tab === "dashboard") renderDashboard();
}

function dashboardStateLabel(id) {
  if (id === "ok") return t("dashboardStateOk");
  return t(DASHBOARD_STATES.find(([key]) => key === id)?.[1] || id);
}

let dashboardRenderCache = { key: null, visible: [], hasItems: false, scrollTop: 0 };

function dashboardRenderKey() {
  return [
    state.folder, state.items, state.duplicatesAnalysis, state.conflictsAnalysis,
    state.healthReport,
    JSON.stringify([state.conflictMarks || {}, state.persistentConflictMarks || {}]),
    JSON.stringify(state.duplicateKeepChoice),
    state.language, state.dashboardFilter, state.dashboardSearch,
    state.dashboardNotice, analysisReadsBusy(), state.dashboardBusy,
    state.quarantineBusy, state.auditBusy, workspaceReadOnly(),
  ];
}

function renderDashboard() {
  if (!el.dashboardList) return;
  void ensureDashboardHealth();
  const renderKey = dashboardRenderKey();
  if (dashboardRenderCache.key &&
      renderKey.every((value, index) => value === dashboardRenderCache.key[index])) {
    // Selection is intentionally not in the key: sync checkboxes/footer in
    // place instead of recreating every row when returning to Cleanup.
    el.dashboardEmpty.classList.toggle("hidden", dashboardRenderCache.hasItems);
    el.dashboardResults.classList.toggle("hidden", !dashboardRenderCache.hasItems);
    el.dashboardSearch.placeholder = t("search");
    el.dashboardState.textContent = state.dashboardNotice ||
      (analysisReadsBusy() ? t("dashboardPending") : "");
    for (const row of el.dashboardList.querySelectorAll(".dashboard-row")) {
      const box = row.querySelector('input[type="checkbox"]');
      if (box) box.checked = state.dashboardSelected.has(row.dataset.path);
    }
    if (el.dashboardList.scrollTop !== dashboardRenderCache.scrollTop) {
      el.dashboardList.scrollTop = dashboardRenderCache.scrollTop;
    }
    renderDashboardSelection(dashboardRenderCache.visible);
    renderHealthTools();
    return;
  }
  const entries = dashboardEntries();
  const hasItems = entries.length > 0;
  el.dashboardEmpty.classList.toggle("hidden", hasItems);
  el.dashboardResults.classList.toggle("hidden", !hasItems);
  el.dashboardSearch.placeholder = t("search");
  el.dashboardState.textContent = state.dashboardNotice ||
    (analysisReadsBusy() ? t("dashboardPending") : "");

  // Filter options with counts.
  const counts = Object.fromEntries(DASHBOARD_STATES.map(([id]) => [id, 0]));
  let problems = 0;
  for (const entry of entries) {
    if (entry.states.length) problems += 1;
    for (const id of entry.states) counts[id] += 1;
  }
  const options = [
    ["problems", `${t("dashboardFilterProblems")} (${problems})`],
    ["all", `${t("dashboardFilterAll")} (${entries.length})`],
    ...DASHBOARD_STATES.map(([id, key]) => [id, `${t(key)} (${counts[id]})`]),
  ];
  el.dashboardFilter.replaceChildren(...options.map(([value, label]) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    option.selected = value === state.dashboardFilter;
    return option;
  }));

  const visible = visibleDashboardEntries();
  const fragment = document.createDocumentFragment();
  for (const { item, states, primary } of visible) {
    const row = document.createElement("div");
    row.className = `dashboard-row dashboard-state-${primary}`;
    row.dataset.path = item.path;
    const check = document.createElement("label");
    check.className = "dashboard-check";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = state.dashboardSelected.has(item.path);
    box.addEventListener("change", () => {
      if (box.checked) state.dashboardSelected.add(item.path);
      else state.dashboardSelected.delete(item.path);
      renderDashboardSelection();
    });
    check.appendChild(box);
    const name = document.createElement("strong");
    name.textContent = item.name;
    name.title = item.relativePath;
    const folder = document.createElement("span");
    folder.textContent = packageFolderLabel(item);
    folder.title = folder.textContent;
    const type = document.createElement("span");
    type.textContent = [item.category, item.subCategory].filter(Boolean).join(" · ") || "—";
    const size = document.createElement("span");
    size.textContent = bytesLabel(item.fileSize || 0);
    const stateCell = document.createElement("span");
    stateCell.className = "dashboard-state-cell";
    for (const id of states.length ? states : ["ok"]) {
      const tag = document.createElement("em");
      tag.className = `dashboard-tag dashboard-state-${id}`;
      tag.textContent = dashboardStateLabel(id);
      stateCell.appendChild(tag);
    }
    const recCell = document.createElement("span");
    recCell.className = "dashboard-rec-cell";
    const rec = dashboardRecommendations().get(dashboardPathKey(item.path));
    if (rec) {
      const recTag = document.createElement("em");
      recTag.className = `dashboard-rec dashboard-rec-${rec.action}`;
      recTag.textContent = t(rec.action === "keep" ? "recKeep" : rec.action === "remove" ? "recRemove" : "recReview");
      const recReason = document.createElement("small");
      recReason.textContent = rec.reason;
      recCell.title = rec.reason;
      recCell.append(recTag, recReason);
    }
    if (states.includes("duplicate") || states.includes("conflict") || states.includes("review")) {
      row.classList.add("dashboard-row-openable");
      row.addEventListener("click", (event) => {
        if (event.target.closest("input, button, label")) return;
        openDashboardDetails(item);
      });
    }
    const open = document.createElement("button");
    open.type = "button";
    open.className = "dashboard-open";
    open.title = t("openLocation");
    open.innerHTML = '<i class="fa-regular fa-folder-open" aria-hidden="true"></i>';
    open.addEventListener("click", () => revealSafe(item.path));
    row.append(check, name, folder, type, size, stateCell, recCell, open);
    fragment.appendChild(row);
  }
  const scrollTop = el.dashboardList.scrollTop || dashboardRenderCache.scrollTop || 0;
  el.dashboardList.replaceChildren(fragment);
  el.dashboardList.scrollTop = scrollTop;
  dashboardRenderCache = { key: renderKey, visible, hasItems, scrollTop };

  el.dashboardLegend.replaceChildren(...[...DASHBOARD_STATES.map(([id]) => id), "ok"].map((id) => {
    const item = document.createElement("span");
    const swatch = document.createElement("i");
    swatch.className = `dashboard-swatch dashboard-state-${id}`;
    item.append(swatch, document.createTextNode(dashboardStateLabel(id)));
    return item;
  }));
  renderDashboardSelection(visible);
  // Resource.cfg coverage, load order and health findings live in this tab.
  renderHealthTools();
}

function renderDashboardSelection(visible = visibleDashboardEntries()) {
  // Drop selections that no longer exist (after a rescan or quarantine).
  const existing = new Set((state.items || []).map((item) => item.path));
  for (const path of [...state.dashboardSelected]) if (!existing.has(path)) state.dashboardSelected.delete(path);
  const count = state.dashboardSelected.size;
  el.dashboardSelection.textContent = `${count} ${t("dashboardSelected")}`;
  el.dashboardClearBtn.disabled = !count;
  const removals = dashboardRecommendedRemovals();
  el.dashboardApplyBtn.textContent = `${t("applyRecommendations")} (${removals.length})`;
  el.dashboardApplyBtn.title = t("applyRecommendationsHelp");
  el.dashboardQuarantineBtn.title = t("dashboardQuarantineHelp");
  el.dashboardApplyBtn.disabled = !removals.length || analysisReadsBusy();
  el.dashboardExportBtn.disabled = !state.folder || analysisReadsBusy() || state.auditBusy;
  el.dashboardQuarantineBtn.disabled =
    !count || state.dashboardBusy || state.quarantineBusy || analysisReadsBusy() || workspaceReadOnly();
  const visiblePaths = visible.map(({ item }) => item.path);
  const selectedVisible = visiblePaths.filter((path) => state.dashboardSelected.has(path)).length;
  el.dashboardSelectVisible.checked = visiblePaths.length > 0 && selectedVisible === visiblePaths.length;
  el.dashboardSelectVisible.indeterminate = selectedVisible > 0 && selectedVisible < visiblePaths.length;
}

async function quarantineDashboardSelection() {
  if (!state.folder || !state.dashboardSelected.size || state.dashboardBusy) return;
  // Never quarantine every copy of a duplicate group.
  const selectedKeys = new Set([...state.dashboardSelected].map(dashboardPathKey));
  for (const group of dashboardDuplicateGroups()) {
    const members = group.members || [];
    if (members.length > 1 && members.every((member) => selectedKeys.has(dashboardPathKey(member.path)))) {
      state.dashboardNotice = t("dashboardKeepOne").replace("{name}", members[0]?.name || "");
      renderDashboard();
      return;
    }
  }
  state.dashboardBusy = true;
  state.dashboardNotice = "";
  // Show the processing popup while the quarantine plan is built (it hashes the
  // selected packages), so there is no silent wait before the confirmation.
  state.quarantinePlanning = true;
  renderDashboardSelection();
  renderBusyModal();
  await nextPaint();
  try {
    state.quarantineSelected = new Set(state.dashboardSelected);
    state.quarantinePlan = await invoke("build_quarantine_plan", {
      folder: state.folder,
      selectedPaths: [...state.quarantineSelected],
    });
    if (state.quarantinePlan?.canExecute) {
      openConfirm("quarantine");
      el.confirmTitle.textContent = t("confirmDashboardQuarantineTitle");
      const ready = state.quarantinePlan.stats?.ready ?? state.quarantineSelected.size;
      el.confirmMessage.textContent = `${t("confirmQuarantineMessage")}\n${ready} ${t("packages")}`;
    } else {
      state.dashboardNotice = `${t("dashboardQuarantineBlocked")} (${state.quarantinePlan?.stats?.blocked ?? 0}).`;
    }
  } catch (error) {
    state.dashboardNotice = String(error);
  } finally {
    state.dashboardBusy = false;
    state.quarantinePlanning = false;
    renderBusyModal();
    renderDashboard();
  }
}

el.dashboardSearch?.addEventListener("input", () => {
  state.dashboardSearch = el.dashboardSearch.value;
  renderDashboard();
});
el.dashboardFilter?.addEventListener("change", () => {
  state.dashboardFilter = el.dashboardFilter.value;
  renderDashboard();
});
el.dashboardSelectVisible?.addEventListener("change", () => {
  for (const { item } of visibleDashboardEntries()) {
    if (el.dashboardSelectVisible.checked) state.dashboardSelected.add(item.path);
    else state.dashboardSelected.delete(item.path);
  }
  renderDashboard();
});
el.dashboardClearBtn?.addEventListener("click", () => {
  state.dashboardSelected.clear();
  renderDashboard();
});
el.dashboardQuarantineBtn?.addEventListener("click", quarantineDashboardSelection);
el.dashboardApplyBtn?.addEventListener("click", () => {
  const removals = dashboardRecommendedRemovals();
  if (!removals.length) return;
  // Applying the recommendations = selecting them and moving them to
  // quarantine (reversible), confirmed first. No separate second step.
  state.dashboardSelected = new Set(removals);
  state.dashboardFilter = "problems";
  renderDashboard();
  quarantineDashboardSelection();
});
el.dashboardExportBtn?.addEventListener("click", exportAuditReport);
el.reviewDetailsCancel?.addEventListener("click", closeReviewDetails);
el.reviewDetailsOrganize?.addEventListener("click", organizeReviewItem);
el.toolsProtectedSearch?.addEventListener("input", () => renderProfileTools());
el.toolsProtectedExpandAll?.addEventListener("click", () => {
  const { nodes } = buildProtectedTree(activeWorkspaceProfile());
  state.protectedTreeExpanded = new Set(
    [...nodes.values()].filter((node) => node.children.length).map((node) => node.key)
  );
  renderProtectedChecklist(activeWorkspaceProfile(), !state.folder || state.toolsBusy);
});
el.toolsProtectedCollapseAll?.addEventListener("click", () => {
  state.protectedTreeExpanded = new Set();
  renderProtectedChecklist(activeWorkspaceProfile(), !state.folder || state.toolsBusy);
});
el.ruleFromPackageCancel?.addEventListener("click", closeRuleFromPackage);
el.ruleFromPackageCreate?.addEventListener("click", createRuleFromPackage);

/* ---------- Recommendations: which copy stays, what can safely leave ---------- */
function dashboardItemsByPath() {
  if (dashboardItemsByPath.memo?.items === state.items) return dashboardItemsByPath.memo.map;
  const map = new Map((state.items || []).map((item) => [dashboardPathKey(item.path), item]));
  dashboardItemsByPath.memo = { items: state.items, map };
  return map;
}

function dashboardCoverage(path) {
  if (dashboardCoverage.memo?.report !== state.healthReport) {
    const map = new Map();
    for (const entry of state.healthReport?.coverage || []) map.set(dashboardPathKey(entry.path), entry);
    dashboardCoverage.memo = { report: state.healthReport, map };
  }
  return dashboardCoverage.memo.map.get(dashboardPathKey(path)) || null;
}

function dashboardIsOrganized(item) {
  if (!item?.destinationPath) return false;
  const folder = packageFolderLabel(item).toLocaleLowerCase();
  return folder === String(item.destinationPath).replace(/\//g, "\\").toLocaleLowerCase();
}

// Score copies by what the game really uses, then by tidiness.
function recommendDuplicateKeeper(group) {
  const items = dashboardItemsByPath();
  const scored = (group.members || []).map((member) => {
    const coverage = dashboardCoverage(member.path);
    const item = items.get(dashboardPathKey(member.path));
    const loaded = coverage ? (coverage.covered ? 1 : 0) : 1;
    const priority = coverage?.priority ?? 0;
    const organized = dashboardIsOrganized(item) ? 1 : 0;
    // Exact copies are byte-identical, so dates say nothing there.
    const modified = group.kind === "content_duplicate" ? (item?.modifiedMs ?? 0) : 0;
    return { member, loaded, priority, organized, modified };
  });
  scored.sort((a, b) =>
    b.loaded - a.loaded || b.priority - a.priority || b.modified - a.modified || b.organized - a.organized ||
    String(a.member.relativePath || "").localeCompare(String(b.member.relativePath || ""))
  );
  const best = scored[0];
  if (!best) return { keep: null, reason: "" };
  const runnerUp = scored[1];
  let reason = t("recReasonKeeperFirst");
  if (runnerUp && (best.loaded !== runnerUp.loaded || best.priority !== runnerUp.priority) && best.priority) {
    reason = t("recReasonKeeperLoaded").replace("{priority}", String(best.priority));
  } else if (runnerUp && best.modified !== runnerUp.modified) {
    reason = t("recReasonKeeperNewest");
  } else if (runnerUp && best.organized !== runnerUp.organized) {
    reason = t("recReasonKeeperOrganized");
  }
  return { keep: best.member, reason };
}

function duplicateGroupKeeper(group) {
  const chosen = state.duplicateKeepChoice[group.id];
  const member = (group.members || []).find((entry) => entry.path === chosen);
  if (member) return { keep: member, reason: t("recReasonKeeperChosen"), chosen: true };
  return { ...recommendDuplicateKeeper(group), chosen: false };
}

// path key -> { action: "keep" | "remove" | "review", reason }
function dashboardRecommendations() {
  const key = [state.items, state.duplicatesAnalysis, state.conflictsAnalysis, state.healthReport,
    JSON.stringify(state.duplicateKeepChoice), state.language];
  if (dashboardRecommendations.memo && key.every((v, i) => v === dashboardRecommendations.memo.key[i])) {
    return dashboardRecommendations.memo.map;
  }
  const map = new Map();
  const set = (path, value) => {
    const k = dashboardPathKey(path);
    const current = map.get(k);
    // "remove" outranks "review", which outranks "keep".
    const rank = { keep: 0, review: 1, remove: 2 };
    if (!current || rank[value.action] > rank[current.action]) map.set(k, value);
  };
  for (const group of dashboardDuplicateGroups()) {
    const { keep, reason } = duplicateGroupKeeper(group);
    if (!keep) continue;
    for (const member of group.members || []) {
      if (member.path === keep.path) set(member.path, { action: "keep", reason });
      else set(member.path, {
        action: "remove",
        reason: t("recReasonExtraCopy").replace("{folder}", packageFolderLabel(keep)),
        groupId: group.id,
      });
    }
  }
  const items = dashboardItemsByPath();
  for (const finding of state.conflictsAnalysis?.findings || []) {
    if (finding.kind === "shared_identical") continue;
    // Same-family coexistence is informational, never a Cleanup conflict.
    if (finding.kind === "script_family_coexistence") continue;
    // Store family coexistence is informational, never a Cleanup conflict.
    if (finding.kind === "store_family_coexistence") continue;
    // Weak pure-script evidence (same class touched) stays in Conflicts for
    // review without coloring the package as conflicted in Cleanup.
    if (finding.kind === "script_touch_conflict" && (finding.scriptRiskScore || 0) < 60) continue;
    if (typeof isInactiveConflictFinding === "function" && isInactiveConflictFinding(finding)) continue;
    const sessionMark = typeof effectiveConflictMark === "function" ? effectiveConflictMark(finding) : "";
    if (sessionMark === "intentional" || sessionMark === "ignored") continue;
    const winnerPath = finding.loadOrderStatus === "resolved_by_priority" ? finding.higherPriorityPath : null;
    const winner = winnerPath && [finding.left, finding.right].find((side) => side?.path === winnerPath);
    const loser = winner && [finding.left, finding.right].find((side) => side && side !== winner);
    const loserItem = loser && items.get(dashboardPathKey(loser.path));
    if (winner && loserItem && (finding.sharedResourceCount ?? 0) >= (loserItem.resourceCount ?? Infinity)) {
      set(loser.path, { action: "remove", reason: t("recReasonOverridden").replace("{name}", winner.name || "") });
      set(winner.path, { action: "keep", reason: t("recReasonKeeperWinner") });
    } else if (winner && loser) {
      set(winner.path, { action: "review", reason: t("recReasonGameUses").replace("{name}", loser.name || "") });
      set(loser.path, { action: "review", reason: t("recReasonGameIgnores").replace("{name}", winner.name || "") });
    } else if (finding.loadOrderStatus === "same_priority") {
      set(finding.left?.path, { action: "review", reason: t("recReasonSamePriority").replace("{name}", finding.right?.name || "") });
      set(finding.right?.path, { action: "review", reason: t("recReasonSamePriority").replace("{name}", finding.left?.name || "") });
    } else {
      set(finding.left?.path, { action: "review", reason: t("recReasonConflictReview") });
      set(finding.right?.path, { action: "review", reason: t("recReasonConflictReview") });
    }
  }
  for (const item of state.items || []) {
    if (item.status !== "invalid" || isContentPatchPackage(item)) continue;
    set(item.path, {
      action: "remove",
      reason: item.contentSource === "the_sims_3_store" ? t("recReasonStore") : t("recReasonUnreadable"),
    });
  }
  const collisionPaths = destinationCollisionPaths();
  for (const item of state.items || []) {
    if (collisionPaths.has(dashboardPathKey(item.path))) {
      set(item.path, { action: "review", reason: t("recReasonCollision") });
    }
  }
  // Safety net: a package can be a duplicate keeper and a conflict loser at the
  // same time, which would mark every copy of a group for removal. Keep one.
  for (const group of dashboardDuplicateGroups()) {
    const members = group.members || [];
    if (members.length < 2) continue;
    const allRemoved = members.every((member) => map.get(dashboardPathKey(member.path))?.action === "remove");
    if (!allRemoved) continue;
    const { keep } = duplicateGroupKeeper(group);
    const survivor = keep && members.some((m) => m.path === keep.path) ? keep : members[0];
    map.set(dashboardPathKey(survivor.path), { action: "keep", reason: t("recReasonKeepOne") });
  }
  dashboardRecommendations.memo = { key, map };
  return map;
}

function dashboardRecommendedRemovals() {
  const removals = [];
  const items = state.items || [];
  const recs = dashboardRecommendations();
  for (const item of items) {
    if (isContentPatchPackage(item)) continue;
    if (recs.get(dashboardPathKey(item.path))?.action === "remove") removals.push(item.path);
  }
  return removals;
}

// Open the details of the duplicate group or conflict a package belongs to.
function openDashboardDetails(item) {
  const key = dashboardPathKey(item.path);
  const group = dashboardDuplicateGroups().find((entry) =>
    (entry.members || []).some((member) => dashboardPathKey(member.path) === key)
  );
  if (group) {
    state.duplicateSelectedId = group.id;
    const { keep } = duplicateGroupKeeper(group);
    state.quarantineSelected.clear();
    for (const member of group.members || []) if (keep && member.path !== keep.path) state.quarantineSelected.add(member.path);
    state.quarantinePlan = null;
    openDuplicateDetails();
    return;
  }
  const severityRank = { high: 3, warning: 2, review: 1, info: 0 };
  const finding = (state.conflictsAnalysis?.findings || [])
    .filter((entry) => entry.kind !== "shared_identical" &&
      [entry.left?.path, entry.right?.path].some((path) => dashboardPathKey(path) === key))
    .sort((a, b) => (severityRank[b.severity] ?? 0) - (severityRank[a.severity] ?? 0))[0];
  if (finding) {
    state.conflictSelectedId = finding.id;
    openConflictDetails();
    return;
  }
  if (item.status === "needs_review") openReviewDetails(item);
}

// "Needs review": explain why, and offer to send the package to Manager Review.
function openReviewDetails(item) {
  if (!el.reviewDetailsModal) return;
  state.reviewDetailsItem = item;
  el.reviewDetailsName.textContent = item.relativePath || item.name;
  // A package in Overrides (or outside Packages) is usually fine where it is;
  // sending it to Manager Review would be wrong, so only explain it.
  const outside = isOutsidePackages(item);
  el.reviewDetailsIntro.textContent = outside ? t("reviewDetailsOutside") : t("reviewDetailsIntro");
  el.reviewDetailsReasons.innerHTML = "";
  const reasons = (item.warnings && item.warnings.length)
    ? item.warnings
    : [item.classificationReason].filter(Boolean);
  for (const reason of reasons.length ? reasons : [t("reviewReasonGeneric")]) {
    const li = document.createElement("li");
    li.textContent = reason;
    el.reviewDetailsReasons.appendChild(li);
  }
  el.reviewDetailsOrganize.classList.toggle("hidden", outside);
  el.reviewDetailsOrganize.disabled = outside || workspaceReadOnly() || state.toolsBusy;
  el.reviewDetailsModal.classList.remove("hidden");
  el.reviewDetailsModal.setAttribute("aria-hidden", "false");
}

function closeReviewDetails() {
  if (!el.reviewDetailsModal) return;
  state.reviewDetailsItem = null;
  el.reviewDetailsModal.classList.add("hidden");
  el.reviewDetailsModal.setAttribute("aria-hidden", "true");
}

// Organizes just this package, which sends it to Packages\Manager Review.
async function organizeReviewItem() {
  const item = state.reviewDetailsItem;
  if (!item || !state.folder || workspaceReadOnly() || state.toolsBusy) return;
  closeReviewDetails();
  state.dashboardBusy = true;
  state.quarantinePlanning = true; // reuse the processing popup
  state.dashboardNotice = "";
  renderBusyModal();
  await nextPaint();
  try {
    const result = await invoke("execute_organization", {
      folder: state.folder,
      language: state.language,
      selectedPaths: [item.path],
      selectedOnly: true,
    });
    state.dashboardNotice = (result?.moved ?? 0) > 0
      ? t("reviewSentNotice").replace("{name}", item.name)
      : t("reviewNotMovedNotice").replace("{name}", item.name);
    await Promise.all([refreshRestoreHistories(), refreshCacheInfo()]);
    state.dashboardBusy = false;
    state.quarantinePlanning = false;
    await scanFolder(false, true);
  } catch (error) {
    state.dashboardNotice = String(error);
  } finally {
    state.dashboardBusy = false;
    state.quarantinePlanning = false;
    renderBusyModal();
    render();
  }
}


// Show the version and the build it came from, so a test build is identifiable.
(function stampBuild() {
  const version = "V1.0.0";
  // "" (final) → just the version; "Beta N" → pre-release channel; any
  // other value is a test-build commit id injected by a workflow.
  const label = !BUILD_ID ? version
    : /^Beta\s+\d+$/i.test(BUILD_ID) ? `${version} | ${BUILD_ID.toUpperCase()}`
    : `${version} · build ${BUILD_ID}`;
  // The in-app title bar shows the app name only; the version lives in the
  // footer badge (above the social divider) and in the OS window/<title>.
  const title = document.querySelector(".winui-window-title");
  if (title) title.textContent = `Veiga's S3CC Manager`;
  const badge = document.querySelector("#build-id");
  if (badge) {
    badge.textContent = label;
    badge.title = /^Beta\s+\d+$/i.test(BUILD_ID) ? `${BUILD_ID.toUpperCase()} pre-release build` : BUILD_ID ? `Build ${BUILD_ID}` : "Final release build";
  }
})();
