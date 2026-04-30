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
      trackStructure: [
        { id: 'main-video', type: 'video', name: '主视频' },
        { id: 'pip-video', type: 'video', name: '画中画' },
        { id: 'bgm', type: 'audio', name: '背景音乐' },
        { id: 'voiceover', type: 'audio', name: '配音' },
        { id: 'subtitle', type: 'subtitle', name: '字幕' },
        { id: 'effect', type: 'effect', name: '特效' },
      ],
      aiPromptPresets: [
        '帮我写一个15秒的抖音短视频脚本，主题是：',
        '生成一个吸引眼球的开头，用于：',
        '写一个反转剧情的短视频文案：',
      ],
      platformSpec: {
        maxDuration: 60,
        aspectRatio: '9:16',
        recommendedFps: 30,
        tags: ['竖屏', '短视频', '60秒内'],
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
      trackStructure: [
        { id: 'main-video', type: 'video', name: '主视频' },
        { id: 'b-roll', type: 'video', name: 'B-Roll素材' },
        { id: 'bgm', type: 'audio', name: '背景音乐' },
        { id: 'voiceover', type: 'audio', name: '配音' },
        { id: 'sfx', type: 'audio', name: '音效' },
        { id: 'subtitle', type: 'subtitle', name: '字幕' },
        { id: 'lower-third', type: 'effect', name: '字幕条' },
      ],
      aiPromptPresets: [
        '帮我写一个YouTube视频脚本，主题是：',
        '生成一个吸引人的视频标题和描述：',
        '写一个10分钟教程视频的大纲：',
      ],
      platformSpec: {
        aspectRatio: '16:9',
        recommendedFps: 30,
        tags: ['横屏', '长视频', '高清'],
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
      trackStructure: [
        { id: 'main-video', type: 'video', name: '主视频' },
        { id: 'bgm', type: 'audio', name: '背景音乐' },
        { id: 'subtitle', type: 'subtitle', name: '字幕' },
        { id: 'sticker', type: 'effect', name: '贴纸' },
      ],
      aiPromptPresets: [
        '帮我写一个小红书种草笔记，产品是：',
        '生成一个小红书爆款标题：',
        '写一个生活分享类笔记文案：',
      ],
      platformSpec: {
        maxDuration: 300,
        aspectRatio: '1:1',
        recommendedFps: 30,
        tags: ['方屏', '图文', '种草'],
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
      trackStructure: [
        { id: 'main-video', type: 'video', name: '主视频' },
        { id: 'face-cam', type: 'video', name: '摄像头' },
        { id: 'bgm', type: 'audio', name: '背景音乐' },
        { id: 'game-audio', type: 'audio', name: '游戏音频' },
        { id: 'voiceover', type: 'audio', name: '配音' },
        { id: 'subtitle', type: 'subtitle', name: '字幕' },
        { id: 'danmaku-style', type: 'effect', name: '弹幕样式' },
      ],
      aiPromptPresets: [
        '帮我写一个B站游戏视频文案，游戏是：',
        '生成一个有趣的视频开头，吸引观众：',
        '写一个科技评测视频脚本：',
      ],
      platformSpec: {
        aspectRatio: '16:9',
        recommendedFps: 60,
        tags: ['横屏', '高帧率', '游戏', '动画'],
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
      trackStructure: [
        { id: 'main-video', type: 'video', name: '主视频' },
        { id: 'bgm', type: 'audio', name: '背景音乐' },
        { id: 'subtitle', type: 'subtitle', name: '字幕' },
      ],
      aiPromptPresets: [
        '帮我写一个视频脚本：',
        '生成视频文案：',
      ],
      platformSpec: {
        aspectRatio: '9:16',
        recommendedFps: 30,
        tags: ['竖屏', '快速预览'],
      },
    },
  },
];
