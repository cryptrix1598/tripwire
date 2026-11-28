"""Mix the voice-over clips (video/voice/<clip>.mp3) into the film, each placed by the shared plan
(scripts/demo_plan.py), then level it for YouTube (-16 LUFS)."""
import subprocess
from pathlib import Path
from demo_plan import PLAN, starts

args, parts = ['ffmpeg', '-y', '-loglevel', 'error', '-i', 'video/tripwire-demo-4k60.mp4'], []
n = 0
for (name, _s, keep, _c, clip, offset), at in zip(PLAN, starts()):
    f = Path(f'video/voice/{clip}.mp3')
    if not f.exists():
        print('missing', f)
        continue
    n += 1
    args += ['-i', str(f)]
    parts.append(f'[{n}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=delays={int(round((at + offset) * 1000))}:all=1[a{n}]')
mix = ''.join(f'[a{i}]' for i in range(1, n + 1)) + f'amix=inputs={n}:normalize=0:dropout_transition=0,loudnorm=I=-16:TP=-1.5:LRA=11,apad[aout]'
subprocess.run(args + ['-filter_complex', ';'.join(parts + [mix]), '-map', '0:v', '-map', '[aout]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k',
                       '-shortest', '-movflags', '+faststart', 'video/tripwire-demo-4k60-voice.mp4'], check=True)
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', 'video/tripwire-demo-4k60-voice.mp4', '-vf', 'scale=1920:1080:flags=lanczos', '-c:v', 'libx264',
                '-preset', 'medium', '-crf', '24', '-r', '60', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', 'video/tripwire-demo-1080p-voice-preview.mp4'], check=True)
print('voiced', n, 'clips')
