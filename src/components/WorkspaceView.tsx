import React, { useEffect, useState } from 'react';
import { FilePlus2, FileText, Folder, MessageSquare, RefreshCw } from 'lucide-react';
import type { WorkspaceFileEntry } from '../shared/types.ts';

interface WorkspaceViewProps {
  files: WorkspaceFileEntry[];
  initialSelectedPath: string | null;
  onReadFile: (path: string) => Promise<string>;
  onWriteFile: (path: string, content: string) => Promise<void>;
  onRefresh: () => Promise<void>;
  onAskBossAboutFile: (path: string) => void;
}

export function WorkspaceView({
  files,
  initialSelectedPath,
  onReadFile,
  onWriteFile,
  onRefresh,
  onAskBossAboutFile
}: WorkspaceViewProps) {
  const realFiles = files.filter((f) => !f.isDirectory);
  const [selectedPath, setSelectedPath] = useState<string | null>(
    initialSelectedPath || realFiles[0]?.relativePath || null
  );
  const [content, setContent] = useState<string>('');
  const [loadingFile, setLoadingFile] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

  const [showCreator, setShowCreator] = useState(false);
  const [newPath, setNewPath] = useState('notes/my-idea.md');
  const [newContent, setNewContent] = useState('# New Project Brief\n\nDescribe what you want Jarvis and the house AIs to build, research, or audit.\n');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (initialSelectedPath) {
      setSelectedPath(initialSelectedPath);
    }
  }, [initialSelectedPath]);

  useEffect(() => {
    if (!selectedPath) {
      setContent('');
      return;
    }
    let cancelled = false;
    setLoadingFile(true);
    setFileError(null);
    onReadFile(selectedPath)
      .then((text) => {
        if (!cancelled) {
          setContent(text);
          setLoadingFile(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setFileError(err instanceof Error ? err.message : 'Unable to read file.');
          setLoadingFile(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedPath, files, onReadFile]);

  const handleCreateFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPath.trim()) return;
    setSaving(true);
    setFileError(null);
    try {
      await onWriteFile(newPath.trim(), newContent);
      await onRefresh();
      setSelectedPath(newPath.trim());
      setShowCreator(false);
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Unable to create file.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="flex-1 overflow-hidden flex flex-col max-w-[1440px] w-full mx-auto px-6 py-6">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[#2D2627]">
        <div>
          <h1 className="font-mono text-xl font-bold uppercase tracking-wide text-[#F2ECEA]">
            Sandboxed Workspace
          </h1>
          <p className="text-xs font-mono text-[#9B918D] mt-1">
            Real local files inside <code className="bg-[#241E20] px-1.5 py-0.5 rounded text-[#48FF3B]">./workspace/</code> produced by Workshop, Research, and Broadcast.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void onRefresh()}
            className="px-3.5 py-2 text-xs font-mono text-[#F2ECEA] bg-[#201B1C] border border-[#383031] hover:border-[#FF6A24] rounded inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setShowCreator((v) => !v)}
            className="px-3.5 py-2 text-xs font-mono font-bold uppercase text-[#141112] bg-[#FF6A24] hover:bg-[#FF8142] rounded inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            {showCreator ? 'Cancel' : 'New File'}
          </button>
        </div>
      </div>

      {showCreator && (
        <form
          onSubmit={handleCreateFile}
          className="mt-5 p-4 bg-[#1D1819] border border-[#342C2D] rounded space-y-3"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="block text-xs font-mono text-[#F2ECEA]">
              Relative Path inside workspace/
              <input
                type="text"
                value={newPath}
                onChange={(e) => setNewPath(e.target.value)}
                required
                className="mt-1 w-full rounded border border-[#383031] px-3 py-2 text-xs font-mono bg-[#120F10] text-[#F2ECEA] focus:outline-none focus:border-[#FF6A24]"
              />
            </label>
          </div>
          <label className="block text-xs font-mono text-[#F2ECEA]">
            File Contents
            <textarea
              rows={4}
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              className="mt-1 w-full rounded border border-[#383031] px-3 py-2 text-xs font-mono bg-[#120F10] text-[#F2ECEA] focus:outline-none focus:border-[#FF6A24]"
            />
          </label>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-mono font-bold uppercase text-[#141112] bg-[#FF6A24] hover:bg-[#FF8142] rounded cursor-pointer"
            >
              {saving ? 'Saving…' : 'Save File'}
            </button>
          </div>
        </form>
      )}

      <div className="mt-5 flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-4 bg-[#1D1819] border border-[#342C2D] rounded flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-[#2D2627] text-xs font-mono font-semibold text-[#F2ECEA] flex items-center justify-between">
            <span>FILES ({realFiles.length})</span>
            <span className="text-[#48FF3B]">SANDBOXED</span>
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-[#292224]">
            {files.length === 0 ? (
              <div className="p-6 text-center text-xs font-mono text-[#9B918D]">
                Workspace is empty. Order Jarvis on The Bridge to generate files.
              </div>
            ) : (
              files.map((entry) => {
                if (entry.isDirectory) {
                  return (
                    <div
                      key={entry.relativePath}
                      className="px-4 py-2 bg-[#161213] text-xs font-mono text-[#9B918D] flex items-center gap-2"
                    >
                      <Folder className="w-3.5 h-3.5 text-[#FFB020]" />
                      <span>{entry.relativePath}/</span>
                    </div>
                  );
                }
                const active = selectedPath === entry.relativePath;
                return (
                  <button
                    key={entry.relativePath}
                    type="button"
                    onClick={() => setSelectedPath(entry.relativePath)}
                    className={`w-full text-left px-4 py-2.5 flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#FF6A24]/20 text-white font-semibold'
                        : 'text-[#D4CBC7] hover:bg-[#241E20]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <FileText className="w-3.5 h-3.5 text-[#FF6A24] shrink-0" />
                      <span className="font-mono truncate">{entry.relativePath}</span>
                    </span>
                    <span className="font-mono text-[11px] text-[#8C817E] shrink-0 tabular-nums">
                      {entry.sizeBytes} B
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </section>

        <section className="lg:col-span-8 bg-[#1D1819] border border-[#342C2D] rounded flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-[#2D2627] flex items-center justify-between gap-3">
            <span className="font-mono text-xs font-medium text-[#F2ECEA] truncate">
              {selectedPath || 'Select a file to inspect'}
            </span>
            {selectedPath && (
              <button
                type="button"
                onClick={() => onAskBossAboutFile(selectedPath)}
                className="px-3 py-1.5 text-xs font-mono font-bold uppercase text-[#141112] bg-[#FF6A24] hover:bg-[#FF8142] rounded inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                Ask Jarvis to Review
              </button>
            )}
          </div>

          <div className="flex-1 overflow-auto p-5 bg-[#120F10]">
            {fileError ? (
              <p className="text-xs font-mono text-[#FF7B89]">{fileError}</p>
            ) : loadingFile ? (
              <p className="text-xs font-mono text-[#9B918D]">Loading file contents…</p>
            ) : selectedPath ? (
              <pre className="text-xs leading-relaxed text-[#EBE3DF] font-mono whitespace-pre-wrap break-words">
                {content}
              </pre>
            ) : (
              <p className="text-xs font-mono text-[#9B918D]">
                Choose a file on the left to inspect outputs written by Friday, Edith, Karen, and Jocasta.
              </p>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
