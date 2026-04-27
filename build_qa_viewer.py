#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
构建 QA 文档查看器 exe
"""

import subprocess
import sys
import os

def build_exe():
    """使用 PyInstaller 构建 exe"""
    
    # PyInstaller 参数
    cmd = [
        sys.executable, '-m', 'PyInstaller',
        '--onefile',  # 单文件
        # 不使用 --windowed，保留控制台
        '--name', 'AIEdit_QA_Viewer',  # 文件名
        '--clean',  # 清理缓存
        '--noconfirm',  # 不确认覆盖
        'qa_viewer.py'
    ]
    
    print("正在构建 exe...")
    print(f"命令: {' '.join(cmd)}")
    
    try:
        result = subprocess.run(cmd, cwd=os.path.dirname(os.path.abspath(__file__)))
        if result.returncode == 0:
            print("\n✅ 构建成功！")
            print("生成的文件: dist/AIEdit_QA_Viewer.exe")
        else:
            print(f"\n❌ 构建失败，返回码: {result.returncode}")
    except Exception as e:
        print(f"\n❌ 构建出错: {e}")

if __name__ == "__main__":
    build_exe()
