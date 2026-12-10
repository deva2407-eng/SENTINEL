export interface AlertInvestigationVisibility {
  showWhatHappened: boolean;
  showWhyItMatters: boolean;
  showObservedSourceEvidence: boolean;
  showAuthorizedAssetContext: boolean;
  showAdminIntakeOverview: boolean;
  showRawSourceJson: boolean;
  showEventTimeline: boolean;
  showAiAnalysisOversight: boolean;
  canRunAiEnrichment: boolean;
  showInvestigationNotes: boolean;
  showAdminAssignmentControls: boolean;
}

/**
 * Role-specific frontend visibility rules for AlertInvestigationPage.
 *
 * Admins see the alert-intake & oversight view (metadata, deterministic intake
 * description, raw source JSON, assignment controls & note, event timeline,
 * notes, and read-only completed AI analysis oversight) without Analyst
 * investigation sections A–D.
 *
 * Assigned Analysts see the full investigation workspace including sections A–D.
 */
export function getAlertInvestigationVisibility(isAdmin: boolean): AlertInvestigationVisibility {
  return {
    showWhatHappened: !isAdmin,
    showWhyItMatters: !isAdmin,
    showObservedSourceEvidence: !isAdmin,
    showAuthorizedAssetContext: !isAdmin,
    showAdminIntakeOverview: isAdmin,
    showRawSourceJson: true,
    showEventTimeline: true,
    showAiAnalysisOversight: true,
    canRunAiEnrichment: !isAdmin,
    showInvestigationNotes: true,
    showAdminAssignmentControls: isAdmin,
  };
}
