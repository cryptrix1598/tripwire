"""Mix the 15 voice-over clips (video/voice/01.mp3 ... 15.mp3) into the film, each at its scene's start
plus an offset that lands it on the action, then level it for YouTube (-16 LUFS)."""
import subprocess
STARTS = [0, 7.5, 13, 33.5, 42, 49, 59, 66.5, 73.5, 81, 88.5, 101, 105.5, 133, 142]
OFFSETS = [0.6, 0.4, 0.4, 0.4, 0.4, 2.4, 3.0, 2.5, 0.4, 0.4, 1.5, 0.4, 7.0, 0.4, 0.4]
args = ['ffmpeg', '-y', '-loglevel', 'error', '-i', 'video/tripwire-demo-4k60.mp4']
for i in range(15):
    args += ['-i', f'video/voice/{i + 1:02d}.mp3']
parts = [f'[{i + 1}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=delays={int(round((STARTS[i] + OFFSETS[i]) * 1000))}:all=1[a{i}]' for i in range(15)]
mix = ''.join(f'[a{i}]' for i in range(15)) + 'amix=inputs=15:normalize=0:dropout_transition=0,loudnorm=I=-16:TP=-1.5:LRA=11,apad[aout]'
subprocess.run(args + ['-filter_complex', ';'.join(parts + [mix]), '-map', '0:v', '-map', '[aout]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k',
                       '-shortest', '-movflags', '+faststart', 'video/tripwire-demo-4k60-voice.mp4'], check=True)
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', 'video/tripwire-demo-4k60-voice.mp4', '-vf', 'scale=1920:1080:flags=lanczos', '-c:v', 'libx264',
                '-preset', 'medium', '-crf', '24', '-r', '60', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', 'video/tripwire-demo-1080p-voice-preview.mp4'], check=True)
print('voiced')
