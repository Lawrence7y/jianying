import React from 'react';

interface WorkflowStep {
  number: number;
  label: string;
}

const WORKFLOW_STEPS: WorkflowStep[] = [
  { number: 1, label: '导入素材' },
  { number: 2, label: 'AI 分析' },
  { number: 3, label: '文本选片' },
  { number: 4, label: '时间线编辑' },
  { number: 5, label: '导出 / 精修' },
];

interface WorkflowNavProps {
  currentStep?: number;
  onStepClick?: (step: number) => void;
}

export default function WorkflowNav({ currentStep = 1, onStepClick }: WorkflowNavProps) {
  return (
    <div className="workflow-nav">
      <div className="workflow-nav-inner">
        {WORKFLOW_STEPS.map((step, index) => (
          <React.Fragment key={step.number}>
            <button
              className={`workflow-step ${currentStep === step.number ? 'active' : ''} ${
                currentStep > step.number ? 'completed' : ''
              }`}
              onClick={() => onStepClick?.(step.number)}
            >
              <span className="workflow-step-number">{step.number}</span>
              <span className="workflow-step-label">{step.label}</span>
            </button>
            {index < WORKFLOW_STEPS.length - 1 && (
              <span className="workflow-arrow">→</span>
            )}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}
