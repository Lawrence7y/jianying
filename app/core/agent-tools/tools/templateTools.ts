import type { Tool, ToolResult, ToolContext } from '../types';

// 项目模板工具

export const templateGetListTool: Tool = {
  name: 'template.getList',
  description: '获取所有可用的项目模板',
  category: 'safe',
  parameters: {},
  handler: async (_args, context): Promise<ToolResult> => {
    try {
      const { useTemplateStore } = await import('../../../frontend/src/store/templateStore');
      const templateStore = useTemplateStore.getState();
      templateStore.loadTemplates();

      const templates = templateStore.templates.map(t => ({
        id: t.id,
        name: t.name,
        description: t.description,
        icon: t.icon,
        isPreset: t.isPreset,
        resolution: `${t.config.project.width}x${t.config.project.height}`,
        fps: t.config.project.fps,
      }));

      return {
        success: true,
        data: { templates, count: templates.length },
        tool: 'template.getList',
      };
    } catch (e: any) {
      return { success: false, error: `获取模板列表失败: ${e.message}`, tool: 'template.getList' };
    }
  },
};

export const templateApplyTool: Tool = {
  name: 'template.apply',
  description: '应用项目模板到当前项目',
  category: 'normal',
  parameters: {
    templateId: { type: 'string', description: '模板ID', required: true },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const templateId = args.templateId as string;
    if (!templateId) {
      return { success: false, error: '缺少模板ID', tool: 'template.apply' };
    }

    try {
      const { useTemplateStore } = await import('../../../frontend/src/store/templateStore');
      const templateStore = useTemplateStore.getState();
      templateStore.loadTemplates();

      const template = templateStore.getTemplateById(templateId);
      if (!template) {
        return { success: false, error: `模板 ${templateId} 不存在`, tool: 'template.apply' };
      }

      const { useProjectStore } = await import('../../../frontend/src/store/projectStore');
      const projectStore = useProjectStore.getState();
      const projectFile = projectStore.projectFile;

      if (!projectFile) {
        return { success: false, error: '当前没有打开的项目', tool: 'template.apply' };
      }

      const now = new Date().toISOString();
      const config = template.config;
      const updatedTimeline = {
        ...projectFile.timeline,
        width: config.project.width,
        height: config.project.height,
        fps: config.project.fps,
        updatedAt: now,
        tracks: projectFile.timeline.tracks.map((track: any) => {
          if (track.id !== 'track_bgm') return track;
          return {
            ...track,
            muted: !config.bgmTrack.enabled,
            metadata: {
              ...(track.metadata ?? {}),
              defaultVolume: config.bgmTrack.defaultVolume,
            },
          };
        }),
      };
      const updatedProjectFile = {
        ...projectFile,
        project: {
          ...projectFile.project,
          name: config.project.name || projectFile.project.name,
          width: config.project.width,
          height: config.project.height,
          fps: config.project.fps,
          updatedAt: now,
        },
        settingsSnapshot: {
          ...projectFile.settingsSnapshot,
          export: {
            ...projectFile.settingsSnapshot.export,
            defaultFormat: config.exportPreset.format,
            defaultResolution: `${config.project.width}x${config.project.height}`,
          },
        },
        timeline: updatedTimeline,
        ai: {
          ...projectFile.ai,
          analysisResults: [
            ...(projectFile.ai?.analysisResults ?? []),
            {
              id: `template_apply_${Date.now()}`,
              type: 'template_apply',
              result: { templateId, templateName: template.name, config },
              createdAt: now,
            },
          ],
        },
        updatedAt: now,
      };

      useProjectStore.setState({
        projectFile: updatedProjectFile,
        isDirty: true,
      });
      templateStore.selectTemplate(templateId);

      return {
        success: true,
        data: {
          templateId,
          templateName: template.name,
          config: template.config,
          appliedProject: {
            width: config.project.width,
            height: config.project.height,
            fps: config.project.fps,
            name: config.project.name,
          },
          message: `已应用模板 "${template.name}"`,
        },
        tool: 'template.apply',
      };
    } catch (e: any) {
      return { success: false, error: `应用模板失败: ${e.message}`, tool: 'template.apply' };
    }
  },
};

export const templateSaveTool: Tool = {
  name: 'template.save',
  description: '将当前项目配置保存为模板',
  category: 'normal',
  parameters: {
    name: { type: 'string', description: '模板名称', required: true },
    description: { type: 'string', description: '模板描述' },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const name = args.name as string;
    if (!name) {
      return { success: false, error: '缺少模板名称', tool: 'template.save' };
    }

    try {
      const { useTemplateStore } = await import('../../../frontend/src/store/templateStore');
      const templateStore = useTemplateStore.getState();

      // 从当前项目配置创建模板
      const templateData = {
        name,
        description: args.description || '',
        icon: '📁',
        config: {
          project: {
            width: context.projectFile?.project?.width || 1920,
            height: context.projectFile?.project?.height || 1080,
            fps: context.projectFile?.project?.fps || 30,
            name: name,
          },
          subtitleStyle: {
            fontSize: 24,
            fontFamily: 'Microsoft YaHei',
            color: '#ffffff',
            backgroundColor: 'rgba(0, 0, 0, 0.6)',
            position: 'bottom' as const,
          },
          bgmTrack: {
            enabled: true,
            defaultVolume: 0.3,
          },
          exportPreset: {
            format: 'mp4' as const,
            quality: 'high' as const,
            bitrate: '8000k',
          },
        },
      };

      templateStore.saveCustomTemplate(templateData);

      return {
        success: true,
        data: { name, message: `已保存模板 "${name}"` },
        tool: 'template.save',
      };
    } catch (e: any) {
      return { success: false, error: `保存模板失败: ${e.message}`, tool: 'template.save' };
    }
  },
};
