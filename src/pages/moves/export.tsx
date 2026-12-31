import type { Project } from '../../api/queries';
import { useExportProject } from '../../api/moves';
import { useWorkspace } from '../../api/queries';
import { FormDialog } from '../../components/dialog';
import { Checkbox } from '../../components/field';
import { useToast } from '../../components/toast';
import { useState } from 'react';

export function ExportProject({ project, onClose }: { project: Project; onClose: () => void }) {
  const { data: workspace } = useWorkspace();
  const canKeepFiles = workspace?.mostFileBytes !== null;
  const [files, setFiles] = useState(true);
  const save = useExportProject();
  const toast = useToast();
  return (
    <FormDialog
      open
      title="Export project"
      description={`Saves ${project.name} as one file. An admin can import it into another workspace, here or on another server. Nothing changes in this one.`}
      submitLabel="Export"
      onClose={onClose}
      busy={save.isPending}
      error={save.error?.message}
      onSubmit={() =>
        save.mutate(files && canKeepFiles, {
          onSuccess: () => {
            onClose();
            toast({
              title: `${project.name} exported`,
              detail: 'The file is with your downloads.',
            });
          },
        })
      }
    >
      <p>
        It has all issues, comments, time and history, also what is private here. Keep it where only
        the right people can open it. Passwords, tokens and the connection to GitHub are not in it.
      </p>
      {canKeepFiles && (
        <label className="flex items-center gap-2">
          <Checkbox checked={files} onChange={() => setFiles(!files)} />
          Include the files attached to issues
        </label>
      )}
    </FormDialog>
  );
}
