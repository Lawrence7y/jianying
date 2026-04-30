import type { VisualSummary, VisualSummarizerConfig } from './types';

export async function generateVisualSummary(
  keyframes: { frames: Array<{ timestamp: number; data: string }> },
  mediaId: string,
  config: VisualSummarizerConfig,
): Promise<VisualSummary> {
  const imageContents = keyframes.frames.map((f) => ({
    type: 'image_url' as const,
    image_url: { url: `data:image/jpeg;base64,${f.data}` },
  }));

  const response = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: '请分析这些视频关键帧。对每一帧，描述画面内容（人物、动作、场景、服装）。然后总结整体视频风格和主要视觉元素。返回JSON格式：{"frames":[{"timestamp":N,"description":"...","tags":["..."]}],"overallDescription":"...","dominantElements":["..."]}',
            },
            ...imageContents,
          ],
        },
      ],
      max_tokens: 1000,
    }),
  });

  if (!response.ok) {
    throw new Error(`Vision API failed: ${response.statusText}`);
  }

  const data = await response.json();
  const content = data.choices[0].message.content;

  const jsonMatch = content.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error('Failed to parse visual summary JSON');

  const parsed = JSON.parse(jsonMatch[0]);
  return { mediaId, ...parsed };
}

export function isVisionModel(model: string): boolean {
  const lower = model.toLowerCase();
  return (
    lower.includes('vision') ||
    lower.includes('gpt-4o') ||
    lower.includes('gpt-4-turbo') ||
    lower.includes('claude-3') ||
    lower.includes('gemini')
  );
}
