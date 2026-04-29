import React, { useEffect, useState } from 'react';
import { useProjectStore } from '../store/projectStore';

export default function SaveGuard() {
  const [show, setShow] = useState(false);
  const isDirty = useProjectStore((s) => s.isDirty);
  const saveProject = useProjectStore((s) => s.saveProject);

  useEffect(() => {
    const api = window.electronAPI;
    if (!api?.onRequestSaveBeforeClose) return;
    const removeListener = api.onRequestSaveBeforeClose(() => {
      if (isDirty) setShow(true);
    });
    return () => {
      if (removeListener) removeListener();
    };
  }, [isDirty]);

  const handleSave = async () => {
    await saveProject();
    setShow(false);
    window.electronAPI?.forceClose();
  };

  const handleDiscard = () => {
    setShow(false);
    window.electronAPI?.forceClose();
  };

  const handleCancel = () => {
    setShow(false);
  };

  if (!show) return null;

  return (
    <div className="modal-overlay">
      <div className="modal" style={{ width: 360 }}>
        <div className="modal-header">
          <h2>未保存的更改</h2>
        </div>
        <div className="modal-body">
          <p>项目有未保存的更改，是否保存？</p>
        </div>
        <div className="modal-footer">
          <button className="btn" onClick={handleCancel}>取消</button>
          <button className="btn" onClick={handleDiscard}>不保存</button>
          <button className="btn btn-primary" onClick={handleSave}>保存</button>
        </div>
      </div>
    </div>
  );
}
