import React, { useEffect } from 'react';
import { useTemplateStore } from '../store/templateStore';
import type { ProjectTemplate } from '@core/templates';

interface TemplateSelectorProps {
  onSelect: (template: ProjectTemplate) => void;
  onCancel: () => void;
}

export default function TemplateSelector({ onSelect, onCancel }: TemplateSelectorProps) {
  const { templates, loadTemplates, selectTemplate, selectedTemplate } = useTemplateStore();

  useEffect(() => {
    loadTemplates();
  }, [loadTemplates]);

  const presetTemplates = templates.filter((t) => t.isPreset);
  const customTemplates = templates.filter((t) => !t.isPreset);

  const handleSelect = (template: ProjectTemplate) => {
    selectTemplate(template.id);
  };

  const handleConfirm = () => {
    if (selectedTemplate) {
      onSelect(selectedTemplate);
    }
  };

  return (
    <div className="modal-overlay workflow-dialog-overlay">
      <div className="modal workflow-dialog workflow-dialog--template">
        <div className="modal-header">
          <h2>选择项目模板</h2>
          <button className="btn" onClick={onCancel}>关闭</button>
        </div>

        <div className="modal-body workflow-dialog-grid">
          <div className="workflow-dialog-section">
            <div className="workflow-dialog-section-title">预设模板</div>
            <div className="template-list">
              {presetTemplates.map((template) => (
                <TemplateCard
                  key={template.id}
                  template={template}
                  isSelected={selectedTemplate?.id === template.id}
                  onClick={() => handleSelect(template)}
                />
              ))}
            </div>
          </div>

          <div className="workflow-dialog-section">
            <div className="workflow-dialog-section-title">自定义模板</div>
            {customTemplates.length > 0 ? (
              <div className="template-list">
                {customTemplates.map((template) => (
                  <TemplateCard
                    key={template.id}
                    template={template}
                    isSelected={selectedTemplate?.id === template.id}
                    onClick={() => handleSelect(template)}
                  />
                ))}
              </div>
            ) : (
              <div className="ui-state ui-state-empty">
                <strong>暂无自定义模板</strong>
                <span>保存项目配置后会出现在这里。</span>
              </div>
            )}

            <div className="workflow-dialog-summary">
              <div className="workflow-dialog-section-title">当前选择</div>
              {selectedTemplate ? (
                <dl className="workflow-dialog-kv">
                  <div><dt>名称</dt><dd>{selectedTemplate.name}</dd></div>
                  <div><dt>尺寸</dt><dd>{selectedTemplate.config.project.width}x{selectedTemplate.config.project.height}</dd></div>
                  <div><dt>帧率</dt><dd>{selectedTemplate.config.project.fps}fps</dd></div>
                </dl>
              ) : (
                <div className="ui-state ui-state-empty">
                  <strong>请选择模板</strong>
                  <span>创建前先确认项目尺寸和帧率。</span>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn" onClick={onCancel}>取消</button>
          <button className="btn btn-primary" onClick={handleConfirm} disabled={!selectedTemplate}>
            创建项目
          </button>
        </div>
      </div>
    </div>
  );
}

function TemplateCard({
  template,
  isSelected,
  onClick,
}: {
  template: ProjectTemplate;
  isSelected: boolean;
  onClick: () => void;
}) {
  const platformSpec = template.config.platformSpec;

  return (
    <button
      type="button"
      onClick={onClick}
      className={`template-list-item ${isSelected ? 'selected' : ''}`}
    >
      <span className="template-list-icon">{template.icon}</span>
      <span className="template-list-content">
        <span className="template-list-title">{template.name}</span>
        <span className="template-list-desc">{template.description}</span>
        {platformSpec?.tags && platformSpec.tags.length > 0 && (
          <span className="template-list-tags">
            {platformSpec.tags.map((tag, i) => (
              <span key={i} className="template-tag">{tag}</span>
            ))}
          </span>
        )}
      </span>
      <span className="template-list-meta">
        {template.config.project.width}x{template.config.project.height} · {template.config.project.fps}fps
        {platformSpec?.aspectRatio && <span className="template-aspect-ratio"> · {platformSpec.aspectRatio}</span>}
      </span>
    </button>
  );
}
