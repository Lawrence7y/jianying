// 项目模板类型定义

export interface ProjectTemplate {
  id: string;
  name: string;
  description: string;
  icon: string;           // 模板图标（emoji）
  isPreset: boolean;      // 是否预设模板
  config: TemplateConfig;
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
}
