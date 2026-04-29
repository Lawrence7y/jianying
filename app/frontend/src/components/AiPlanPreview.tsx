import React from 'react';
import { useAiCommandStore } from '../store/aiCommandStore';
import type { AiCommandPlan } from '@core/command-system';

interface PlanDiff {
  addedClips: number;
  removedClips: number;
  modifiedClips: number;
  selectedSegments: number;
  exportTargets: string[];
  details: string[];
  willChangeTimeline: boolean;
}

function computePlanDiff(plan: AiCommandPlan | null): PlanDiff | null {
  if (!plan || plan.status !== 'ready') return null;
  const diff: PlanDiff = {
    addedClips: 0,
    removedClips: 0,
    modifiedClips: 0,
    selectedSegments: 0,
    exportTargets: [],
    details: [],
    willChangeTimeline: false,
  };
  for (const cmd of plan.commands) {
    switch (cmd.type) {
      case 'create_clip_from_transcript': {
        const count = (cmd.payload.transcriptSegmentIds as string[])?.length ?? 0;
        diff.addedClips += count;
        diff.selectedSegments = count;
        diff.details.push(`选中 ${count} 个文本片段${cmd.payload.appendToTimeline ? '并添加到时间线' : ''}`);
        if (cmd.payload.appendToTimeline) diff.willChangeTimeline = true;
        break;
      }
      case 'delete_clip': {
        const count = (cmd.payload.clipIds as string[])?.length ?? 0;
        diff.removedClips += count;
        diff.details.push(`删除 ${count} 个片段`);
        break;
      }
      case 'trim_clip': {
        diff.modifiedClips += 1;
        diff.details.push(`裁剪片段 ${cmd.payload.clipId}`);
        break;
      }
      case 'export_final_video':
        diff.exportTargets.push(`MP4 成片 (${cmd.payload.format})`);
        break;
      case 'export_jianying_draft':
        diff.exportTargets.push(`剪映草稿 (Skill/JyProject)`);
        break;
    }
  }
  return diff;
}

export default function AiPlanPreview() {
  const plan = useAiCommandStore((s) => s.currentPlan);
  const mode = useAiCommandStore((s) => s.mode);
  const lastError = useAiCommandStore((s) => s.lastError);
  const confirmPlan = useAiCommandStore((s) => s.confirmPlan);
  const cancelPlan = useAiCommandStore((s) => s.cancelPlan);

  if (!plan || mode !== 'plan_ready') return null;

  return (
    <div className="modal-overlay">
      <div className="modal" style={{ width: 400 }}>
        <div className="modal-header"><h2>AI 操作计划</h2></div>
        <div className="modal-body">
          {lastError && (
            <div style={{ marginBottom: 10, padding: 8, borderRadius: 6, background: '#fef2f2', border: '1px solid #fecaca', fontSize: 11, color: '#991b1b', lineHeight: 1.4 }}>
              {lastError}
            </div>
          )}
          {plan.status === 'needs_clarification' && (
            <p style={{ color: '#ca8a04' }}>{plan.clarificationMessage}</p>
          )}
          {plan.status === 'unsupported' && (
            <div>
              <p style={{ color: '#e03a3a' }}>{plan.clarificationMessage || '暂不支持该指令'}</p>
              {plan.summary && <p style={{ marginTop: 8, color: '#6b7280', fontSize: 12 }}>Summary: {plan.summary}</p>}
            </div>
          )}
          {plan.status === 'ready' && (
            <>
              <p style={{ fontWeight: 500 }}>{plan.summary}</p>
              {plan.warnings?.length > 0 && (
                <div style={{ marginTop: 8, fontSize: 12, color: '#ca8a04' }}>
                  {plan.warnings?.map((w: string, i: number) => <div key={i}>⚠ {w}</div>)}
                </div>
              )}
              {plan.roughCut && (
                <div style={{ marginTop: 8, padding: 10, borderRadius: 8, background: '#eff6ff', border: '1px solid #bfdbfe', fontSize: 12, lineHeight: 1.6 }}>
                  <p style={{ fontWeight: 600, marginBottom: 4 }}>AI 粗剪候选</p>
                  <p>规则：{plan.roughCut.criteria === 'keyword' ? '关键词' : plan.roughCut.criteria === 'topic' ? '主题' : '废话候选'}</p>
                  <p>条件：{plan.roughCut.query}</p>
                  <p>命中：{plan.roughCut.matchedSegmentIds.length} 个文本片段，覆盖 {plan.roughCut.matchedMediaCount} 个素材/转写来源</p>
                  <p>{plan.roughCut.willChangeTimeline ? '确认后会添加到时间线，可撤销。' : '仅选择候选文本，不会直接修改时间线。'}</p>
                </div>
              )}
              {plan.generatedText && (
                <div style={{ marginTop: 8, padding: 10, borderRadius: 8, background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: 12, lineHeight: 1.6 }}>
                  <p style={{ fontWeight: 600, marginBottom: 4 }}>标题/摘要建议</p>
                  {(plan.generatedText.titles ?? []).map((title, index) => (
                    <div key={index}>标题 {index + 1}：{title}</div>
                  ))}
                  <p style={{ marginTop: 6 }}>摘要：{plan.generatedText.summary}</p>
                  <p style={{ marginTop: 4, color: '#64748b' }}>这些建议不会写入项目文件。</p>
                </div>
              )}
              {plan.requiresDoubleConfirm && (
                <div style={{ marginTop: 8, padding: 10, background: '#fef2f2', borderRadius: 8, fontSize: 12, color: '#e03a3a', border: '1px solid #fecaca', lineHeight: 1.6 }}>
                  <p style={{ fontWeight: 600, marginBottom: 4 }}>⚠ 高风险操作</p>
                  {plan.commands.some((c) => c.type === 'delete_clip') && <p>· 将删除时间线中的片段</p>}
                  {plan.commands.some((c) => c.type === 'export_final_video') && <p>· 将导出最终视频</p>}
                  {plan.commands.some((c) => c.type === 'export_jianying_draft') && <p>· 将导出剪映草稿</p>}
                  {plan.commands.some((c) => c.type === 'remove_silence') && <p>· 将移除时间线中的所有静音部分</p>}
                  {plan.commands.some((c) => c.type === 'remove_filler_words') && <p>· 将移除时间线中的废话部分</p>}
                  {plan.commands.some((c) => c.type === 'compress_to_duration') && <p>· 将压缩时间线到指定时长</p>}
                  <p style={{ marginTop: 4 }}>执行前会保存快照，可撤销。确认继续？</p>
                </div>
              )}
              {(() => {
                const diff = computePlanDiff(plan);
                if (!diff) return null;
                return (
                  <div style={{ fontSize: 12, lineHeight: 1.8, marginBottom: 8 }}>
                    <p style={{ fontWeight: 500, marginBottom: 4 }}>将执行以下操作：</p>
                    {diff.addedClips > 0 && <div style={{ color: '#16a34a' }}>+ 新增 timeline clips: {diff.addedClips} 个</div>}
                    {diff.removedClips > 0 && <div style={{ color: '#e03a3a' }}>- 删除 timeline clips: {diff.removedClips} 个</div>}
                    {diff.modifiedClips > 0 && <div style={{ color: '#ca8a04' }}>~ 修改 clips: {diff.modifiedClips} 个</div>}
                    {diff.selectedSegments > 0 && <div>选中 transcript segments: {diff.selectedSegments} 个</div>}
                    {diff.exportTargets.map((t: string, i: number) => <div key={i}>导出目标: {t}</div>)}
                  </div>
                );
              })()}
              {plan.commands.length === 0 && !plan.roughCut && !plan.generatedText && (
                <div style={{ marginTop: 8, padding: 10, borderRadius: 6, background: '#fefce8', border: '1px solid #fde68a', fontSize: 12, color: '#92400e' }}>
                  <p>⚠️ AI 返回了空计划（无操作命令）</p>
                  <p style={{ marginTop: 4, fontSize: 11 }}>可能原因：LLM 无法将您的指令映射到可用操作，或返回的命令类型不被支持。</p>
                  <p style={{ marginTop: 4, fontSize: 11 }}>建议：尝试使用更具体的指令（如"导出剪映草稿"），或切换到规则模式。</p>
                </div>
              )}
              <div style={{ marginTop: 8, fontSize: 11, color: '#6b7280' }}>
                {plan.commands.length > 0 ? `${plan.commands.length} 条命令` : '无操作命令 — 以上信息仅供查看'}
              </div>
            </>
          )}
          {plan.status !== 'ready' && plan.status !== 'needs_clarification' && plan.status !== 'unsupported' && (
            <div style={{ color: '#e03a3a' }}>
              <p>未知计划状态: {plan.status}</p>
              <p style={{ fontSize: 11, marginTop: 4 }}>请查看开发者控制台获取更多信息。</p>
            </div>
          )}
        </div>
        <div className="modal-footer">
          <button className="btn" onClick={cancelPlan}>
            {plan.status === 'ready' ? '取消' : '关闭'}
          </button>
          {plan.status === 'ready' && plan.commands.length > 0 && (
            <button className="btn btn-primary" onClick={confirmPlan}>
              {plan.requiresDoubleConfirm ? '确认执行（高风险）' : '确认执行'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
