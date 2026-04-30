// 项目模板类型定义

export interface ProjectTemplate {
  id: string;
  name: string;
  description: string;
  icon: string;           // 模板图标（emoji）
  isPreset: boolean;      // 是否预设模板
  config: TemplateConfig;
}

export interface TrackConfig {
  id: string;
  type: 'video' | 'audio' | 'subtitle' | 'effect';
  name: string;
  locked?: boolean;
}

export interface PlatformSpec {
  maxDuration?: number;
  aspectRatio?: string;
  recommendedFps?: number;
  tags?: string[];
}

export interface TemplateConfig {
  // 项目设置
  project: {
    width: number;
    height: number;
    fps: number;
    name: string;
  };
  // 字幕样式
  subtitleStyle: {
    fontSize: number;
    fontFamily: string;
    color: string;
    backgroundColor: string;
    position: 'top' | 'bottom' | 'center';
  };
  // BGM轨道
  bgmTrack: {
    enabled: boolean;
    defaultVolume: number;
  };
  // 导出预设
  exportPreset: {
    format: 'mp4' | 'mov';
    quality: 'high' | 'medium' | 'low';
    bitrate: string;
  };
  // 轨道结构
  trackStructure?: TrackConfig[];
  // AI提示词预设
  aiPromptPresets?: string[];
  // 平台规格
  platformSpec?: PlatformSpec;
}
