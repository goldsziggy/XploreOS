import React from 'react';
import { useParentMode } from './ParentModeContext';
import { EducationTodayPanel } from './EducationTodayPanel';
import { EducationCatalogPanel } from './EducationCatalogPanel';
import { WorksheetLabStudio } from './ParentWorksheetLab';

export const EducationTab: React.FC = () => {
  const {
    token,
    child,
    currentSegment,
    worksheets,
    labSeedDetail,
    labSeedPrompt,
    setError,
    setStatusNote,
    loadChildSchoolBundle,
    reload,
    onChanged,
  } = useParentMode();

  if (!child) {
    return <p style={{ color: 'var(--xplore-text-muted, #9CA3AF)' }}>Add an explorer profile first.</p>;
  }
  if (currentSegment === 'today') return <EducationTodayPanel />;
  if (currentSegment === 'catalog_compass') return <EducationCatalogPanel />;
  return (
    <WorksheetLabStudio
      token={token}
      childId={child.id}
      childName={child.displayName}
      worksheets={worksheets}
      initialDetail={labSeedDetail}
      initialPrompt={labSeedPrompt}
      onRefreshWorksheets={async () => {
        await loadChildSchoolBundle(child.id);
        await reload();
      }}
      onStatusNote={(msg) => setStatusNote(msg)}
      onError={(msg) => setError(msg)}
      onChanged={onChanged}
    />
  );
};
