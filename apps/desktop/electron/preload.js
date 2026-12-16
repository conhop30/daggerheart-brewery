const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('daggerheart', {
  list: (collection) => ipcRenderer.invoke('store:list', collection),
  listSubclassesByParentClass: (parentClassId) =>
    ipcRenderer.invoke('store:listSubclassesByParentClass', parentClassId),
  listCardsByDomain: (domainId) => ipcRenderer.invoke('store:listCardsByDomain', domainId),
  listPartyMembersByCampaign: (campaignId) =>
    ipcRenderer.invoke('store:listPartyMembersByCampaign', campaignId),
  listPartyMembersBySession: (sessionId) => ipcRenderer.invoke('store:listPartyMembersBySession', sessionId),
  listSessionsByCampaign: (campaignId) => ipcRenderer.invoke('store:listSessionsByCampaign', campaignId),
  listJournalEntriesByCampaign: (campaignId) =>
    ipcRenderer.invoke('store:listJournalEntriesByCampaign', campaignId),
  addSessionLoot: (sessionId, entry) => ipcRenderer.invoke('store:addSessionLoot', sessionId, entry),
  addItemToSession: (sessionId, item) => ipcRenderer.invoke('store:addItemToSession', sessionId, item),
  sendItemToCampaign: (campaignId, item) => ipcRenderer.invoke('store:sendItemToCampaign', campaignId, item),
  removeSessionLoot: (sessionId, entryId) => ipcRenderer.invoke('store:removeSessionLoot', sessionId, entryId),
  listSessionAdversariesBySession: (sessionId) =>
    ipcRenderer.invoke('store:listSessionAdversariesBySession', sessionId),
  listSessionEnvironmentsBySession: (sessionId) =>
    ipcRenderer.invoke('store:listSessionEnvironmentsBySession', sessionId),
  listCombatsBySession: (sessionId) => ipcRenderer.invoke('store:listCombatsBySession', sessionId),
  listNoteTabsBySession: (sessionId) => ipcRenderer.invoke('store:listNoteTabsBySession', sessionId),
  cloneSession: (sourceId, options) => ipcRenderer.invoke('store:cloneSession', sourceId, options),
  importMusicFiles: (regionId) => ipcRenderer.invoke('music:importFiles', regionId),
  importDroppedMusicPaths: (regionId, filePaths) => ipcRenderer.invoke('music:importDroppedPaths', regionId, filePaths),
  copyMusicTrackToRegion: (trackId, targetRegionId) => ipcRenderer.invoke('music:copyTrackToRegion', trackId, targetRegionId),
  listSubclassBackdrops: () => ipcRenderer.invoke('backdrops:list'),
  importFrameImage: () => ipcRenderer.invoke('frames:importImage'),
  importFrameImagePaths: (filePaths) => ipcRenderer.invoke('frames:importImagePaths', filePaths),
  exportFramePdf: (suggestedName) => ipcRenderer.invoke('frames:exportPdf', suggestedName),
  importCampaignImages: (campaignId) => ipcRenderer.invoke('campaignImages:import', campaignId),
  importCampaignImagePaths: (campaignId, filePaths) => ipcRenderer.invoke('campaignImages:importPaths', campaignId, filePaths),
  removeCampaignImage: (id) => ipcRenderer.invoke('campaignImages:remove', id),
  create: (collection, data) => ipcRenderer.invoke('store:create', collection, data),
  update: (collection, id, patch, ctx) => ipcRenderer.invoke('store:update', collection, id, patch, ctx),
  remove: (collection, id, ctx) => ipcRenderer.invoke('store:remove', collection, id, ctx),
  exportData: () => ipcRenderer.invoke('store:export'),
  importData: () => ipcRenderer.invoke('store:import'),
  getVersion: () => ipcRenderer.invoke('app:getVersion'),
  getUpdateState: () => ipcRenderer.invoke('update:getState'),
  checkForUpdates: () => ipcRenderer.invoke('update:check'),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  // Returns an unsubscribe function.
  onUpdateState: (callback) => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('update:state', listener);
    return () => ipcRenderer.removeListener('update:state', listener);
  },
  saveImage: (dataUrl, defaultName) => ipcRenderer.invoke('file:saveImage', dataUrl, defaultName),
  getWindowSize: () => ipcRenderer.invoke('window:getSize'),
  setWindowSize: (width, height) => ipcRenderer.invoke('window:setSize', { width, height }),
  setFramelessMode: (enabled) => ipcRenderer.invoke('window:setFrameless', enabled),
  quitApp: () => ipcRenderer.invoke('app:quit'),
});
