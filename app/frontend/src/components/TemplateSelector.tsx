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

  const presetTemplates = templates.filter(t => t.isPreset);
  const customTemplates = templates.filter(t => !t.isPreset);

  const handleSelect = (template: ProjectTemplate) => {
    selectTemplate(template.id);
  };

  const handleConfirm = () => {
    if (selectedTemplate) {
      onSelect(selectedTemplate);
    }
  };

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(0, 0, 0, 0.5)',
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'center',
      zIndex: 1000,
    }}>
      <div style={{
        backgroundColor: '#1e1e1e',
        borderRadius: '12px',
        padding: '24px',
        width: '600px',
        maxHeight: '80vh',
        overflow: 'auto',
      }}>
        <h2 style={{ margin: '0 0 20px 0', color: '#fff' }}>选择项目模板</h2>
        
        {/* 预设模板 */}
        <div style={{ marginBottom: '20px' }}>
          <h3 style={{ color: '#aaa', margin: '0 0 12px 0' }}>预设模板</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px' }}>
            {presetTemplates.map(template => (
              <TemplateCard
                key={template.id}
                template={template}
                isSelected={selectedTemplate?.id === template.id}
                onClick={() => handleSelect(template)}
              />
            ))}
          </div>
        </div>

        {/* 自定义模板 */}
        {customTemplates.length > 0 && (
          <div style={{ marginBottom: '20px' }}>
            <h3 style={{ color: '#aaa', margin: '0 0 12px 0' }}>自定义模板</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px' }}>
              {customTemplates.map(template => (
                <TemplateCard
                  key={template.id}
                  template={template}
                  isSelected={selectedTemplate?.id === template.id}
                  onClick={() => handleSelect(template)}
                />
              ))}
            </div>
          </div>
        )}

        {/* 按钮 */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '20px' }}>
          <button
            onClick={onCancel}
            style={{
              padding: '8px 16px',
              backgroundColor: '#444',
              color: '#fff',
              border: 'none',
              borderRadius: '6px',
              cursor: 'pointer',
            }}
          >
            取消
          </button>
          <button
            onClick={handleConfirm}
            disabled={!selectedTemplate}
            style={{
              padding: '8px 16px',
              backgroundColor: selectedTemplate ? '#3b82f6' : '#666',
              color: '#fff',
              border: 'none',
              borderRadius: '6px',
              cursor: selectedTemplate ? 'pointer' : 'not-allowed',
            }}
          >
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
  onClick 
}: { 
  template: ProjectTemplate; 
  isSelected: boolean; 
  onClick: () => void;
}) {
  return (
    <div
      onClick={onClick}
      style={{
        padding: '16px',
        backgroundColor: isSelected ? '#3b82f6' : '#2a2a2a',
        borderRadius: '8px',
        cursor: 'pointer',
        border: isSelected ? '2px solid #60a5fa' : '2px solid transparent',
        transition: 'all 0.2s',
      }}
    >
      <div style={{ fontSize: '24px', marginBottom: '8px' }}>{template.icon}</div>
      <div style={{ color: '#fff', fontWeight: 'bold', marginBottom: '4px' }}>{template.name}</div>
      <div style={{ color: '#aaa', fontSize: '12px' }}>{template.description}</div>
      <div style={{ color: '#888', fontSize: '11px', marginTop: '8px' }}>
        {template.config.project.width}x{template.config.project.height} • {template.config.project.fps}fps
      </div>
    </div>
  );
}
