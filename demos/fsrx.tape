# Re-record with: demos/render.sh fsrx   (needs vhs, ffmpeg and fsrx on PATH)
# The clip shows the same text twice, first plain, then through fsrx, then fsrx's two other ways in:
# high contrast (-c) and text piped in on stdin.
Output demos/fsrx.raw.mp4
Set Shell "bash"
Set FontSize 40
Set Width 1920
Set Height 1080
Set Padding 56
Set Framerate 30
Set TypingSpeed 75ms
Set Theme { "name": "Cursor Dark", "background": "#141414", "foreground": "#e4e4e4", "cursor": "#e4e4e4", "selection": "#404040", "black": "#242424", "red": "#fc6b83", "green": "#3fa266", "yellow": "#d2943e", "blue": "#81a1c1", "magenta": "#b48ead", "cyan": "#88c0d0", "white": "#e4e4e4", "brightBlack": "#6a6a6a", "brightRed": "#fc6b83", "brightGreen": "#70b489", "brightYellow": "#f1b467", "brightBlue": "#87a6c4", "brightMagenta": "#b48ead", "brightCyan": "#88c0d0", "brightWhite": "#e4e4e4" }

Hide
Type "export PS1='$ ' && mkdir -p /tmp/fsrx-demo && cd /tmp/fsrx-demo" Enter
Type "cat > notes.txt <<'EOF'" Enter
Type "The best tools get out of your way. A good" Enter
Type "terminal program starts at once, does one" Enter
Type "thing well, and leaves you alone to think." Enter
Type "EOF" Enter
Type "clear" Enter
Sleep 500ms
Show

Sleep 600ms
Type "cat notes.txt"
Sleep 300ms
Enter
Sleep 1800ms
Type "fsrx notes.txt"
Sleep 300ms
Enter
Sleep 3000ms
Type "fsrx -c notes.txt"
Sleep 300ms
Enter
Sleep 2500ms
Type "echo 'or pipe in any text at all' | fsrx"
Sleep 300ms
Enter
Sleep 3000ms
