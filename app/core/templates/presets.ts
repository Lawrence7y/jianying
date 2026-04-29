import type { ProjectTemplate } from './types';

export const PRESET_TEMPLATES: ProjectTemplate[] = [
  {
    id: 'douyin',
    name: '抖音竖屏',
    description: '9:16竖屏，适合短视频',
    icon: '📱',
    isPreset: true,
    config: {
      project: {
        width: 1080,
        height: 1920,
        fps: 30,
        name: '抖音视频',
      },
      subtitleStyle: {
        fontSize: 24,
        fontFamily: 'Microsoft YaHei',
        color: '#ffffff',
        backgroundColor: 'rgba(0, 0, 0, 0.6)',
        position: 'bottom',
      },
      bgmTrack: {
        enabled: true,
        defaultVolume: 0.3,
      },
      exportPreset: {
        format: 'mp4',
        quality: 'high',
        bitrate: '8000k',
      },
    },
  },
  {
    id: 'youtube',
    name: 'YouTube横屏',
    description: '16:9横屏，适合长视频',
    icon: '🎬',
    isPreset: true,
    config: {
      project: {
        width: 1920,
        height: 1080,
        fps: 30,
        name: 'YouTube视频',
      },
      subtitleStyle: {
        fontSize: 32,
        fontFamily: 'Microsoft YaHei',
        color: '#ffffff',
        backgroundColor: 'rgba(0, 0, 0, 0.7)',
        position: 'bottom',
      },
      bgmTrack: {
        enabled: true,
        defaultVolume: 0.2,
      },
      exportPreset: {
        format: 'mp4',
        quality: 'high',
        bitrate: '12000k',
      },
    },
  },
  {
    id: 'xiaohongshu',
    name: '小红书方屏',
    description: '1:1方屏，适合图文',
    icon: '📕',
    isPreset: true,
    config: {
      project: {
        width: 1080,
        height: 1080,
        fps: 30,
        name: '小红书笔记',
      },
      subtitleStyle: {
        fontSize: 22,
        fontFamily: 'Microsoft YaHei',
        color: '#333333',
        backgroundColor: 'rgba(255, 255, 255, 0.8)',
        position: 'bottom',
      },
      bgmTrack: {
        enabled: true,
        defaultVolume: 0.25,
      },
      exportPreset: {
        format: 'mp4',
        quality: 'medium',
        bitrate: '6000k',
      },
    },
  },
  {
    id: 'bilibili',
    name: 'B站横屏',
    description: '16:9高帧率，适合游戏/动画',
    icon: '📺',
    isPreset: true,
    config: {
      project: {
        width: 1920,
        height: 1080,
        fps: 60,
        name: 'B站视频',
      },
      subtitleStyle: {
        fontSize: 28,
        fontFamily: 'Microsoft YaHei',
        color: '#ffffff',
        backgroundColor: 'rgba(0, 0, 0, 0.6)',
        position: 'bottom',
      },
      bgmTrack: {
        enabled: true,
        defaultVolume: 0.2,
      },
      exportPreset: {
        format: 'mp4',
        quality: 'high',
        bitrate: '15000k',
      },
    },
  },
  {
    id: 'general',
    name: '通用竖屏',
    description: '9:16低分辨率，适合快速预览',
    icon: '📐',
    isPreset: true,
    config: {
      project: {
        width: 720,
        height: 1280,
        fps: 30,
        name: '新项目',
      },
      subtitleStyle: {
        fontSize: 20,
        fontFamily: 'Microsoft YaHei',
        color: '#ffffff',
        backgroundColor: 'rgba(0, 0, 0, 0.5)',
        position: 'bottom',
      },
      bgmTrack: {
        enabled: false,
        defaultVolume: 0.3,
      },
      exportPreset: {
        format: 'mp4',
        quality: 'medium',
        bitrate: '4000k',
      },
    },
  },
];
