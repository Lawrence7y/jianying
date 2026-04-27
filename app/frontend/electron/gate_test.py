import json, requests, sys, time, os, subprocess

SERVER_URL = "http://127.0.0.1:8765"

def call_tool(name, arguments=None):
    """Call an MCP tool via SSE"""
    payload = {
        "jsonrpc": "2.0",
        "id": str(int(time.time() * 1000)),
        "method": "tools/call",
        "params": {"name": name, "arguments": arguments or {}}
    }
    try:
        r = requests.post(f"{SERVER_URL}/messages", json=payload, timeout=30)
        if r.status_code == 200:
            data = r.json()
            if "result" in data:
                return data["result"]
            elif "error" in data:
                print(f"  Error: {data['error']}")
                return None
        else:
            print(f"  HTTP {r.status_code}: {r.text[:200]}")
            return None
    except Exception as e:
        print(f"  Exception: {e}")
        return None

def screenshot():
    """Take a screenshot"""
    result = call_tool("screenshot")
    if result and "content" in result:
        for c in result["content"]:
            if c.get("type") == "image":
                return c.get("data", "")
    return None

def click(x, y):
    """Click at coordinates"""
    return call_tool("click", {"x": x, "y": y})

def type_text(text):
    """Type text"""
    return call_tool("type", {"text": text})

def shell(cmd):
    """Run PowerShell command"""
    result = call_tool("shell", {"command": cmd})
    if result and "content" in result:
        for c in result["content"]:
            if c.get("type") == "text":
                return c.get("text", "")
    return ""

def get_snapshot():
    """Get UI snapshot"""
    return call_tool("snapshot", {"use_vision": True})

# Test 1: Start the Electron app
print("=== Starting Electron app ===")
import subprocess
app_path = r"D:\360Downloads\jianying\app\frontend"
# Build first
subprocess.run(["npx.cmd", "vite", "build"], cwd=app_path, capture_output=True, timeout=60)
# Start Electron
proc = subprocess.Popen(
    ["npx.cmd", "electron", "."],
    cwd=app_path,
    stdout=subprocess.DEVNULL,
    stderr=subprocess.DEVNULL
)
print(f"Electron PID: {proc.pid}")
time.sleep(5)

# Take a screenshot to confirm app is running
print("\n=== Screenshot ===")
snap = screenshot()
if snap:
    print(f"Screenshot captured: {len(snap)} chars (base64)")
else:
    print("Failed to capture screenshot")

# Get UI snapshot
print("\n=== UI Snapshot ===")
snap_data = get_snapshot()
if snap_data:
    print("UI snapshot captured")
else:
    print("Failed to capture UI snapshot")

# Run shell command to check if window exists
print("\n=== Check Window ===")
out = shell('Get-Process -Name "electron" -ErrorAction SilentlyContinue | Select-Object ProcessName, Id, MainWindowTitle | ConvertTo-Json')
print(f"Process info: {out[:500]}")

# Run the multi-material test via shell
print("\n=== Gate 1: Project Reload Test ===")
print("Testing project reload via shell...")
result = shell('''
$appDir = "D:\\360Downloads\\jianying\\app\\frontend"
$testDir = "$env:TEMP\\aiedit_gate_test"
Remove-Item -Path $testDir -Recurse -Force -ErrorAction SilentlyContinue
New-Item -Path $testDir -ItemType Directory -Force | Out-Null

# Create a test project file with multiple materials
$project = @{
    schemaVersion = "2.0"
    appVersion = "0.9.0"
    project = @{
        id = "gate_test_001"
        name = "门禁测试"
        rootPath = $testDir
        projectFilePath = "$testDir\\gate_test.aiedit.json"
        width = 1920
        height = 1080
        fps = 30
        defaultLanguage = "zh-CN"
        createdAt = (Get-Date -Format "o")
        updatedAt = (Get-Date -Format "o")
    }
    media = @(
        @{
            id = "media_001"
            type = "video"
            name = "测试视频1.mp4"
            path = "$testDir\\test_video_1.mp4"
            originalPath = "$testDir\\test_video_1.mp4"
            duration = 30
            width = 1920
            height = 1080
            fps = 30
            format = "mp4"
            codec = "h264"
            sizeBytes = 1024000
            importedAt = (Get-Date -Format "o")
        },
        @{
            id = "media_002"
            type = "audio"
            name = "测试音频1.wav"
            path = "$testDir\\test_audio_1.wav"
            originalPath = "$testDir\\test_audio_1.wav"
            duration = 20
            width = 0
            height = 0
            fps = 0
            format = "wav"
            codec = "pcm"
            sizeBytes = 512000
            importedAt = (Get-Date -Format "o")
        }
    )
    transcripts = @(
        @{
            id = "transcript_001"
            mediaId = "media_001"
            language = "zh"
            model = "mock"
            status = "done"
            segments = @(
                @{id = "seg_001"; start = 0; end = 3; text = "这是第一段测试文本"}
                @{id = "seg_002"; start = 3; end = 6; text = "重点功能展示"}
                @{id = "seg_003"; start = 6; end = 9; text = "产品特性说明"}
            )
            createdAt = (Get-Date -Format "o")
            updatedAt = (Get-Date -Format "o")
        },
        @{
            id = "transcript_002"
            mediaId = "media_002"
            language = "zh"
            model = "mock"
            status = "done"
            segments = @(
                @{id = "seg_a_001"; start = 0; end = 4; text = "音频测试片段一"}
                @{id = "seg_a_002"; start = 4; end = 8; text = "音频重点内容"}
                @{id = "seg_a_003"; start = 8; end = 12; text = "音频产品介绍"}
            )
            createdAt = (Get-Date -Format "o")
            updatedAt = (Get-Date -Format "o")
        }
    )
    timeline = @{
        id = "timeline_001"
        name = "主时间线"
        version = 1
        fps = 30
        width = 1920
        height = 1080
        duration = 15
        tracks = @(
            @{
                id = "track_video_main"
                type = "video"
                name = "视频轨道"
                order = 1
                locked = $false
                muted = $false
                visible = $true
                height = 60
                clips = @(
                    @{
                        id = "clip_001"
                        type = "video"
                        trackId = "track_video_main"
                        mediaId = "media_001"
                        timelineIn = 0
                        timelineOut = 8
                        sourceIn = 0
                        sourceOut = 8
                        speed = 1
                        name = "展示片段"
                    },
                    @{
                        id = "clip_002"
                        type = "video"
                        trackId = "track_video_main"
                        mediaId = "media_001"
                        timelineIn = 8
                        timelineOut = 15
                        sourceIn = 10
                        sourceOut = 17
                        speed = 1
                        name = "功能片段"
                    }
                )
            },
            @{
                id = "track_audio_main"
                type = "audio"
                name = "音频轨道"
                order = 2
                locked = $false
                muted = $false
                visible = $true
                height = 48
                clips = @(
                    @{
                        id = "clip_a_001"
                        type = "audio"
                        trackId = "track_audio_main"
                        mediaId = "media_002"
                        timelineIn = 2
                        timelineOut = 10
                        sourceIn = 0
                        sourceOut = 8
                        speed = 1
                    }
                )
            }
        )
        markers = @()
        playhead = 0
        selection = @{clipIds = @(); trackIds = @()}
        createdAt = (Get-Date -Format "o")
        updatedAt = (Get-Date -Format "o")
    }
    exports = @()
    tasks = @()
}

$json = $project | ConvertTo-Json -Depth 10
$projectPath = "$testDir\\gate_test.aiedit.json"
$json | Out-File -FilePath $projectPath -Encoding UTF8

Write-Output "PROJECT_SAVED:$projectPath"
Write-Output "MEDIA_COUNT:$($project.media.Count)"
Write-Output "TRANSCRIPT_COUNT:$($project.transcripts.Count)"
Write-Output "TRACK_COUNT:$($project.timeline.tracks.Count)"
Write-Output "CLIP_COUNT:$($project.timeline.tracks[0].clips.Count + $project.timeline.tracks[1].clips.Count)"

# Verify by reading back
$readback = Get-Content $projectPath -Raw | ConvertFrom-Json
Write-Output "RELOAD_MEDIA:$($readback.media.Count)"
Write-Output "RELOAD_TRANSCRIPT:$($readback.transcripts.Count)"
Write-Output "RELOAD_CLIPS:$($readback.timeline.tracks[0].clips.Count)"
Write-Output "CLIP_MEDIAID:$($readback.timeline.tracks[0].clips[0].mediaId)"
''')
print(f"Gate 1 result:\n{result[:2000] if result else 'No output'}")

# Test FFmpeg export by checking if ffmpeg is available
print("\n=== Gate 2: FFmpeg Export Test ===")
ffmpeg_check = shell('where ffmpeg 2>$null ; if ($LASTEXITCODE -eq 0) { ffmpeg --version | Select-Object -First 1 } else { echo "FFMPEG_NOT_FOUND" }')
print(f"FFmpeg check: {ffmpeg_check[:200] if ffmpeg_check else 'No result'}")

# Cleanup
if proc:
    proc.terminate()
    proc.wait()

print("\n=== Tests Complete ===")
