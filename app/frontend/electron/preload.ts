import { contextBridge, ipcRenderer } from 'electron';

export interface ImportedFileInfo {
  filePath: string;
  name: string;
  size: number;
}

export interface ElectronAPI {
  openProject: () => Promise<{ filePath: string; content: string } | null>;
  createProjectDialog: () => Promise<string | null>;
  importMedia: () => Promise<ImportedFileInfo[]>;
  readProjectFile: (filePath: string) => Promise<string | null>;
  writeProjectFile: (filePath: string, content: string) => Promise<boolean>;
  mkdir: (dirPath: string) => Promise<boolean>;
  exists: (filePath: string) => Promise<boolean>;
  openPath: (dirPath: string) => Promise<boolean>;
  getTmpDir: () => Promise<string>;
  saveAsProject: () => Promise<string | null>;
  selectDirectory: () => Promise<string | null>;
  selectFilePath: (filters: { name: string; extensions: string[] }[]) => Promise<string | null>;
  checkPathExists: (filePath: string) => Promise<boolean>;
  checkPathWritable: (dirPath: string) => Promise<boolean>;
  setDirty: (dirty: boolean) => Promise<void>;
  onRequestSaveBeforeClose: (callback: () => void) => () => void;
  forceClose: () => void;
  runDependencyCheck: (inputs: Record<string, string>) => Promise<any[]>;
  depsCheckAll: (settings: Record<string, string>) => Promise<any[]>;
  depsCheckOne: (key: string, settings: Record<string, string>) => Promise<any>;
  exportDiagnosticLog: (snapshot: Record<string, unknown>) => Promise<string | null>;
  loadSettings: () => Promise<Record<string, unknown>>;
  saveSettings: (data: Record<string, unknown>) => Promise<boolean>;
  writeRendererLog: (message: string) => Promise<boolean>;
  jianyingExport: (input: { script: string; pythonPath: string; draftName: string }) => Promise<any>;
  planWithLLM: (input: { userPrompt: string; plannerContext: any; systemPrompt?: string }) => Promise<any>;
  testLLMConnection: () => Promise<any>;
  saveApiKey: (key: string) => Promise<boolean>;
  getApiKeyStatus: () => Promise<{ hasApiKey: boolean; apiKeyMasked: string }>;
  openUserGuide: () => Promise<{ ok: boolean; path?: string; error?: string }>;
  getAppVersion: () => Promise<string>;
  getMediaInfo: (filePath: string) => Promise<any>;
  jianyingPreflight: (input: { pythonPath: string; skillRoot: string; jianyingPath: string }) => Promise<any>;
  importJianyingDraft: () => Promise<any>;
  planWithLLMStream: (input: { userPrompt: string; plannerContext: any; systemPrompt?: string; messages?: Array<{ role: string; content: string }> }) => Promise<any>;
  onLlmChunk: (callback: (data: { delta: string }) => void) => void;
  onLlmDone: (callback: (data: { fullContent: string }) => void) => void;
  removeLlmListeners: () => void;
  cancelLlmPlan: () => void;
}

const api: ElectronAPI = {
  openProject: () => ipcRenderer.invoke('dialog:openProject'),
  createProjectDialog: () => ipcRenderer.invoke('dialog:createProject'),
  importMedia: () => ipcRenderer.invoke('dialog:importMedia'),
  readProjectFile: (filePath: string) => ipcRenderer.invoke('project:readFile', filePath),
  writeProjectFile: (filePath: string, content: string) =>
    ipcRenderer.invoke('project:writeFile', filePath, content),
  mkdir: (dirPath: string) => ipcRenderer.invoke('project:mkdir', dirPath),
  exists: (filePath: string) => ipcRenderer.invoke('project:exists', filePath),
  openPath: (dirPath: string) => ipcRenderer.invoke('shell:openPath', dirPath),
  getTmpDir: () => ipcRenderer.invoke('os:tmpdir'),
  saveAsProject: () => ipcRenderer.invoke('dialog:saveAsProject'),
  selectDirectory: () => ipcRenderer.invoke('dialog:selectDirectory'),
  selectFilePath: (filters) => ipcRenderer.invoke('dialog:selectFilePath', filters),
  checkPathExists: (filePath) => ipcRenderer.invoke('dialog:checkPathExists', filePath),
  checkPathWritable: (dirPath) => ipcRenderer.invoke('dialog:checkPathWritable', dirPath),
  setDirty: (dirty: boolean) => ipcRenderer.invoke('project:setDirty', dirty),
  onRequestSaveBeforeClose: (callback: () => void) => {
    ipcRenderer.on('project:requestSaveBeforeClose', callback);
    return () => {
      ipcRenderer.removeListener('project:requestSaveBeforeClose', callback);
    };
  },
  forceClose: () => ipcRenderer.send('project:forceClose'),
  runDependencyCheck: (inputs: Record<string, string>) => ipcRenderer.invoke('dependency:check', inputs),
  depsCheckAll: (settings: Record<string, string>) => ipcRenderer.invoke('deps:checkAll', settings),
  depsCheckOne: (key: string, settings: Record<string, string>) => ipcRenderer.invoke('deps:checkOne', key, settings),
  exportDiagnosticLog: (snapshot: Record<string, unknown>) => ipcRenderer.invoke('diagnostic:export', snapshot),
  loadSettings: () => ipcRenderer.invoke('settings:load'),
  saveSettings: (data: Record<string, unknown>) => ipcRenderer.invoke('settings:save', data),
  writeRendererLog: (message: string) => ipcRenderer.invoke('logger:renderer', message),
  jianyingExport: (input: { script: string; pythonPath: string; draftName: string }) => ipcRenderer.invoke('jianying:export', input),
  planWithLLM: (input: { userPrompt: string; plannerContext: any; systemPrompt?: string }) => ipcRenderer.invoke('llm:plan', input),
  testLLMConnection: () => ipcRenderer.invoke('llm:testConnection'),
  saveApiKey: (key: string) => ipcRenderer.invoke('settings:saveApiKey', key),
  getApiKeyStatus: () => ipcRenderer.invoke('settings:getApiKeyStatus'),
  openUserGuide: () => ipcRenderer.invoke('help:openUserGuide'),
  getAppVersion: () => ipcRenderer.invoke('app:getVersion'),
  getMediaInfo: (filePath: string) => ipcRenderer.invoke('media:getInfo', filePath),
  jianyingPreflight: (input) => ipcRenderer.invoke('jianying:preflight', input),
  importJianyingDraft: () => ipcRenderer.invoke('jianying:importDraft'),
  planWithLLMStream: (input) => ipcRenderer.invoke('llm:plan:stream', input),
  onLlmChunk: (callback: (data: { delta: string }) => void) => {
    ipcRenderer.on('llm:chunk', (_event, data) => callback(data));
  },
  onLlmDone: (callback: (data: { fullContent: string }) => void) => {
    ipcRenderer.on('llm:done', (_event, data) => callback(data));
  },
  removeLlmListeners: () => {
    ipcRenderer.removeAllListeners('llm:chunk');
    ipcRenderer.removeAllListeners('llm:done');
  },
  cancelLlmPlan: () => {
    ipcRenderer.send('llm:cancel');
  },
};

contextBridge.exposeInMainWorld('electronAPI', api);
