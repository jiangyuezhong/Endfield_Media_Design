#define MyAppName "EFMD 本地媒资库"
#define MyAppVersion "1.1.0"
#define MyAppPublisher "EFMD"

[Setup]
AppId={{8D3B4E72-2C1A-4F6B-AE0D-7C4A5E9B2F11}
AppName={#MyAppName}
SetupIconFile=EFMD.ico
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={localappdata}\EFMD
DefaultGroupName=EFMD
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=..\dist
OutputBaseFilename=EFMD-Setup
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
UninstallDisplayName={#MyAppName}
UninstallDisplayIcon={app}\EFMD.cmd
CloseApplications=no
RestartApplications=no
AllowNoIcons=yes

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "创建桌面快捷方式"; GroupDescription: "附加任务:"; Flags: checkedonce

[Files]
Source: "..\build\installer-payload\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\EFMD 本地媒资库"; Filename: "{app}\EFMD.cmd"; WorkingDir: "{app}"
Name: "{group}\开放防火墙端口"; Filename: "{app}\开放防火墙端口.cmd"; WorkingDir: "{app}"
Name: "{autodesktop}\EFMD 本地媒资库"; Filename: "{app}\EFMD.cmd"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{app}\EFMD.cmd"; WorkingDir: "{app}"; Description: "启动 EFMD 本地媒资库"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
Type: filesandordirs; Name: "{app}\app\.cache"
