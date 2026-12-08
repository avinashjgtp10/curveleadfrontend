import { dateTimeInputToUTC, getWorkspaceTimezone } from '../../utils/dateTime.js';
import { formatLeadTime, leadZone, zoneAbbreviation } from '../../utils/leadTime.js';

// Under a date/time picker (entered in the workspace timezone): what that moment is for the lead, so nobody schedules
// a 10 AM call that lands at 11:30 PM for the lead.
export default function LeadTimeHint({ value, lead }) {
  if (!value || !lead) return null;
  let utc;
  try { utc = dateTimeInputToUTC(value); } catch { return null; }
  const zone = leadZone(lead, new Date(utc));
  const workspace = getWorkspaceTimezone();
  if (zone.timezone === workspace) return null; // same clock: nothing to add
  return (
    <p className="text-[11px] text-gray-500 mt-1">
      Entered in workspace time ({zoneAbbreviation(workspace, new Date(utc))}) · for the lead: <span className="font-medium text-gray-700">{formatLeadTime(utc, lead)}</span>
      {zone.fallback ? ' (lead location unknown)' : ''}
    </p>
  );
}
