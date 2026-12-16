/* Lightweight UI translation layer. Chinese is the source language.
   English / Japanese / French / German / Russian strings are AI translations. */
(function (global) {
  const LANGUAGES = {
    zh: { label: '中文（原文）', short: '中文' },
    en: { label: 'English · AI translation', short: 'EN', ai: true },
    ja: { label: '日本語 · AI 翻訳', short: '日本語', ai: true },
    fr: { label: 'Français · Traduction IA', short: 'FR', ai: true },
    de: { label: 'Deutsch · KI-Übersetzung', short: 'DE', ai: true },
    ru: { label: 'Русский · ИИ-перевод', short: 'RU', ai: true },
  };

  // [Chinese, English, Japanese, French, German, Russian]
  const TERMS = [
    ["空文件夹","Empty folder","空のフォルダ","Dossier vide","Leerer Ordner","Пустая папка"],
    ["笔记","Notes","ノート","Notes","Notizen","Заметки"],
    ["视频","Video","動画","Vidéo","Video","Видео"],
    ["播放视频","Play video","動画を再生","Lire la vidéo","Video abspielen","Воспроизвести видео"],
    ["分帧","Frames","フレーム","Images clés","Frames","Кадры"],
    ["封面帧","Cover frame","カバー","Image de couverture","Titelbild","Кадр обложки"],
    ["中间帧","Middle frame","中間フレーム","Image médiane","Mittleres Bild","Средний кадр"],
    ["尾帧","Tail frame","ラストフレーム","Dernière image","Letztes Bild","Последний кадр"],
    ["保存笔记","Save note","ノートを保存","Enregistrer la note","Notiz speichern","Сохранить заметку"],
    ["保存中…","Saving…","保存中…","Enregistrement…","Speichern…","Сохранение…"],
    ["已清空","Cleared","クリア済み","Effacé","Geleert","Очищено"],
    ["还没有笔记","No notes yet","ノートはまだありません","Pas encore de note","Noch keine Notiz","Заметок пока нет"],
    ["给这张图片写点笔记…","Write a note about this image…","この画像にノートを書く…","Écrire une note sur cette image…","Notiz zu diesem Bild schreiben…","Написать заметку об этом изображении…"],
    ["给这首歌写点笔记…","Write a note about this track…","この曲にノートを書く…","Écrire une note sur ce morceau…","Notiz zu diesem Titel schreiben…","Написать заметку об этом треке…"],
    ["新建文件夹","New folder","新しいフォルダ","Nouveau dossier","Neuer Ordner","Новая папка"],
    ["新文件夹名称","New folder name","新しいフォルダ名","Nom du nouveau dossier","Name des neuen Ordners","Имя новой папки"],
    ["创建在“目标文件夹”下","Created under the target folder","保存先フォルダの下に作成","Créé dans le dossier cible","Im Zielordner erstellt","Создаётся в целевой папке"],
    ["个分类","categories","分類","catégories","Kategorien","категорий"],
    ["还没有文件夹。创建一个，或直接往 library 目录里放一个目录。","No folders yet. Create one, or add a directory to library.","フォルダがありません。作成するか、library にディレクトリを追加してください。","Aucun dossier. Créez-en un ou ajoutez un répertoire dans library.","Noch keine Ordner. Erstelle einen oder füge ein Verzeichnis in library hinzu.","Папок нет. Создайте папку или добавьте каталог в library."],
    ["这台机器上的图像与音乐，按文件夹归档。打开文件夹，按文件时间翻阅；不经过云端，也不上传任何内容。","Images and music on this machine, organized by folder. Open a folder and browse by file time; no cloud, no uploads.","このマシン上の画像と音楽をフォルダーごとに整理。フォルダーを開き、ファイル時刻順に閲覧。クラウドもアップロードもありません。","Images et musiques de cette machine, classées par dossier. Ouvrez un dossier et parcourez par date de fichier ; aucun cloud, aucun envoi.","Bilder und Musik auf diesem Rechner, nach Ordnern organisiert. Ordner öffnen und nach Dateizeit durchsehen; keine Cloud, keine Uploads.","Изображения и музыка на этом компьютере, упорядоченные по папкам. Откройте папку и просматривайте по времени файла; без облака и загрузок."],
    ["筛选文件夹名称","Filter folder names","フォルダ名で絞り込む","Filtrer les noms de dossiers","Ordnernamen filtern","Фильтр по именам папок"],
    ["图片、音频和 LRC 自动进入媒体库；其他文件自动进入共享区。也可以在这里管理、下载和删除。","Images, audio and LRC go to the library automatically; other files go to the shared area. Manage, download and delete here.","画像・音声・LRC は自動でライブラリへ。その他のファイルは共有エリアへ。ここで管理・ダウンロード・削除できます。","Les images, l’audio et les LRC vont automatiquement dans la bibliothèque ; les autres fichiers dans la zone partagée. Gérez, téléchargez et supprimez ici.","Bilder, Audio und LRC landen automatisch in der Bibliothek; andere Dateien im geteilten Bereich. Hier verwalten, herunterladen und löschen.","Изображения, аудио и LRC автоматически попадают в библиотеку; остальные файлы — в общую область. Управляйте, скачивайте и удаляйте здесь."],
    ["图片/音频/视频/LRC → 媒体库；APK、EXE、MID、ZIP 等 → 共享文件。","Images/audio/video/LRC → library; APK, EXE, MID, ZIP etc. → shared files.","画像/音声/LRC → ライブラリ、APK/EXE/MID/ZIP など → 共有ファイル。","Images/audio/LRC → bibliothèque ; APK, EXE, MID, ZIP, etc. → fichiers partagés.","Bilder/Audio/LRC → Bibliothek; APK, EXE, MID, ZIP usw. → geteilte Dateien.","Изображения/аудио/LRC → библиотека; APK, EXE, MID, ZIP и др. → общие файлы."],
    ["上传或选择共享区里的 .mid/.midi 文件，查看钢琴卷帘并用 Web Audio 合成播放。","Upload or choose a .mid/.midi file from the shared area, view the piano roll and play it with Web Audio.","共有エリアの .mid/.midi をアップロードまたは選択し、ピアノロールを表示して Web Audio で再生します。","Téléversez ou choisissez un fichier .mid/.midi partagé, affichez le piano roll et lisez-le avec Web Audio.","Laden Sie eine .mid/.midi-Datei aus dem geteilten Bereich, sehen Sie die Klavierrolle und spielen Sie sie mit Web Audio ab.","Загрузите или выберите файл .mid/.midi из общей области, посмотрите пиано-ролл и воспроизведите его через Web Audio."],
    ["在浏览器里解码音频，转成 WAV 或 MP3，再保存回媒体库。原始文件不会被修改。","Decode audio in the browser, convert to WAV or MP3, then save it back to the library. The original is not modified.","ブラウザーで音声をデコードし、WAV または MP3 に変換してライブラリへ保存。元ファイルは変更しません。","Décodez l’audio dans le navigateur, convertissez en WAV ou MP3, puis enregistrez dans la bibliothèque. L’original n’est pas modifié.","Audio im Browser dekodieren, in WAV oder MP3 umwandeln und in der Bibliothek speichern. Das Original bleibt unverändert.","Декодируйте аудио в браузере, преобразуйте в WAV или MP3 и сохраните в библиотеку. Оригинал не изменяется."],
    ["本地媒资库", "Local archive", "ローカルアーカイブ", "Archive locale", "Lokales Archiv", "Локальный архив"],
    ["资料库", "Library", "ライブラリ", "Bibliothèque", "Bibliothek", "Библиотека"],
    ["终端", "Terminal", "ターミナル", "Terminal", "Terminal", "Терминал"],
    ["搜索", "Search", "検索", "Rechercher", "Suchen", "Поиск"],
    ["文件", "Files", "ファイル", "Fichiers", "Dateien", "Файлы"],
    ["连接", "Connect", "接続", "Connexion", "Verbinden", "Подключение"],
    ["夜间", "Night", "ナイト", "Nuit", "Nacht", "Ночь"],
    ["日间", "Day", "デイ", "Jour", "Tag", "День"],
    ["语言", "Language", "言語", "Langue", "Sprache", "Язык"],
    ["主导航", "Main navigation", "メインナビ", "Navigation principale", "Hauptnavigation", "Основная навигация"],
    ["连接中", "Connecting", "接続中", "Connexion…", "Verbinden…", "Подключение…"],
    ["内网在线", "LAN online", "LAN オンライン", "LAN en ligne", "LAN online", "LAN онлайн"],
    ["已断开", "Disconnected", "切断", "Déconnecté", "Getrennt", "Отключено"],
    ["仅内网", "LAN only", "LAN のみ", "LAN uniquement", "Nur LAN", "Только LAN"],
    ["正在读取媒体库", "Reading library", "ライブラリを読み込み中", "Lecture de la bibliothèque", "Bibliothek wird gelesen", "Чтение библиотеки"],
    ["正在扫描媒体库", "Scanning library", "ライブラリをスキャン中", "Analyse de la bibliothèque", "Bibliothek wird gescannt", "Сканирование библиотеки"],
    ["重新扫描", "Rescan", "再スキャン", "Réanalyser", "Neu scannen", "Пересканировать"],
    ["重新扫描媒体库", "Rescan library", "ライブラリを再スキャン", "Réanalyser la bibliothèque", "Bibliothek neu scannen", "Пересканировать библиотеку"],
    ["媒体库扫描完成", "Library scan complete", "ライブラリのスキャン完了", "Analyse terminée", "Scan abgeschlossen", "Сканирование завершено"],
    ["无法读取媒体库", "Cannot read library", "ライブラリを読み込めません", "Impossible de lire la bibliothèque", "Bibliothek nicht lesbar", "Не удалось прочитать библиотеку"],
    ["本地服务没有响应", "Local service is not responding", "ローカルサービスが応答しません", "Le service local ne répond pas", "Lokaler Dienst antwortet nicht", "Локальная служба не отвечает"],
    ["重新连接", "Reconnect", "再接続", "Reconnecter", "Neu verbinden", "Переподключить"],
    ["正在读取文件夹", "Reading folders", "フォルダを読み込み中", "Lecture des dossiers", "Ordner werden gelesen", "Чтение папок"],
    ["正在整理文件夹", "Organizing folders", "フォルダを整理中", "Organisation des dossiers", "Ordner werden sortiert", "Сортировка папок"],
    ["读取媒体库", "Read library", "ライブラリを読む", "Lire la bibliothèque", "Bibliothek lesen", "Читать библиотеку"],
    ["正在读取文件", "Reading files", "ファイルを読み込み中", "Lecture des fichiers", "Dateien werden gelesen", "Чтение файлов"],
    ["扫描中", "Scanning", "スキャン中", "Analyse…", "Scan…", "Сканирование"],
    ["读取中", "Loading", "読み込み中", "Chargement", "Laden", "Загрузка"],
    ["搜索中", "Searching", "検索中", "Recherche…", "Suche…", "Поиск…"],
    ["媒体库", "Library", "ライブラリ", "Bibliothèque", "Bibliothek", "Библиотека"],
    ["文件夹", "Folders", "フォルダ", "Dossiers", "Ordner", "Папки"],
    ["图像", "Images", "画像", "Images", "Bilder", "Изображения"],
    ["音乐", "Music", "音楽", "Musique", "Musik", "Музыка"],
    ["曲目", "Tracks", "曲", "Pistes", "Titel", "Треки"],
    ["混合", "Mixed", "ミックス", "Mixte", "Gemischt", "Смешанное"],
    ["全部", "All", "すべて", "Tout", "Alle", "Все"],
    ["更新", "Updated", "更新", "Mis à jour", "Aktualisiert", "Обновлено"],
    ["打开", "Open", "開く", "Ouvrir", "Öffnen", "Открыть"],
    ["查看", "View", "表示", "Voir", "Ansehen", "Просмотр"],
    ["清空", "Clear", "クリア", "Effacer", "Leeren", "Очистить"],
    ["上传", "Upload", "アップロード", "Téléverser", "Hochladen", "Загрузить"],
    ["下载", "Download", "ダウンロード", "Télécharger", "Herunterladen", "Скачать"],
    ["删除", "Delete", "削除", "Supprimer", "Löschen", "Удалить"],
    ["选择", "Select", "選択", "Choisir", "Auswählen", "Выбрать"],
    ["载入", "Load", "読み込む", "Charger", "Laden", "Загрузить"],
    ["播放", "Play", "再生", "Lire", "Abspielen", "Играть"],
    ["停止", "Stop", "停止", "Arrêter", "Stopp", "Стоп"],
    ["暂停", "Pause", "一時停止", "Pause", "Pause", "Пауза"],
    ["静音", "Mute", "ミュート", "Muet", "Stumm", "Без звука"],
    ["取消静音", "Unmute", "ミュート解除", "Rétablir le son", "Ton an", "Включить звук"],
    ["音量", "Volume", "音量", "Volume", "Lautstärke", "Громкость"],
    ["歌词", "Lyrics", "歌詞", "Paroles", "Songtext", "Текст"],
    ["正在播放", "Now playing", "再生中", "Lecture en cours", "Wird abgespielt", "Сейчас играет"],
    ["搜索全部", "Search all", "すべて検索", "Tout rechercher", "Alles suchen", "Искать везде"],
    ["浏览文件夹", "Browse folders", "フォルダを見る", "Parcourir les dossiers", "Ordner durchsuchen", "Просмотреть папки"],
    ["按类型筛选", "Filter by type", "種類で絞り込む", "Filtrer par type", "Nach Typ filtern", "Фильтр по типу"],
    ["从最新看起", "Newest first", "新しい順", "Plus récent", "Neueste zuerst", "Сначала новые"],
    ["最新在前", "Newest first", "新しい順", "Plus récent", "Neueste zuerst", "Сначала новые"],
    ["最早在前", "Oldest first", "古い順", "Plus ancien", "Älteste zuerst", "Сначала старые"],
    ["按文件时间", "By file time", "ファイル時刻順", "Par date de fichier", "Nach Dateizeit", "По времени файла"],
    ["上传文件", "Upload files", "ファイルをアップロード", "Téléverser des fichiers", "Dateien hochladen", "Загрузить файлы"],
    ["选择文件", "Choose files", "ファイルを選択", "Choisir des fichiers", "Dateien wählen", "Выбрать файлы"],
    ["文件管理", "File manager", "ファイル管理", "Gestion des fichiers", "Dateiverwaltung", "Управление файлами"],
    ["MIDI 可视化", "MIDI visualizer", "MIDI 可視化", "Visualiseur MIDI", "MIDI-Visualisierung", "Визуализатор MIDI"],
    ["音频转换", "Audio convert", "音声変換", "Conversion audio", "Audio umwandeln", "Преобразование аудио"],
    ["共享文件", "Shared files", "共有ファイル", "Fichiers partagés", "Geteilte Dateien", "Общие файлы"],
    ["共享", "Shared", "共有", "Partagé", "Geteilt", "Общее"],
    ["安装包", "Packages", "パッケージ", "Paquets", "Pakete", "Пакеты"],
    ["自动分流", "Smart routing", "自動振り分け", "Tri automatique", "Automatische Zuordnung", "Автораспределение"],
    ["目标文件夹", "Target folder", "保存先フォルダ", "Dossier cible", "Zielordner", "Целевая папка"],
    ["移入媒体库", "Move to library", "ライブラリへ移動", "Déplacer vers la bibliothèque", "In Bibliothek verschieben", "В библиотеку"],
    ["媒体库根目录", "Library root", "ライブラリのルート", "Racine de la bibliothèque", "Bibliotheksstamm", "Корень библиотеки"],
    ["未分组 / 根目录", "Ungrouped / root", "未分類 / ルート", "Non groupé / racine", "Unsortiert / Stamm", "Без группы / корень"],
    ["保存到媒体库", "Save to library", "ライブラリに保存", "Enregistrer dans la bibliothèque", "In Bibliothek speichern", "Сохранить в библиотеку"],
    ["开始转换", "Start conversion", "変換開始", "Lancer la conversion", "Konvertierung starten", "Начать преобразование"],
    ["输出格式", "Output format", "出力形式", "Format de sortie", "Ausgabeformat", "Формат вывода"],
    ["源音频", "Source audio", "元の音声", "Audio source", "Quellaudio", "Исходное аудио"],
    ["转换结果", "Result", "変換結果", "Résultat", "Ergebnis", "Результат"],
    ["直接下载", "Direct download", "直接ダウンロード", "Téléchargement direct", "Direkt herunterladen", "Скачать напрямую"],
    ["保存到", "Save to", "保存先", "Enregistrer dans", "Speichern in", "Сохранить в"],
    ["上传中", "Uploading", "アップロード中", "Téléversement…", "Hochladen…", "Загрузка…"],
    ["准备上传", "Preparing upload", "アップロード準備", "Préparation…", "Upload vorbereiten", "Подготовка загрузки"],
    ["上传完成", "Upload complete", "アップロード完了", "Téléversement terminé", "Upload abgeschlossen", "Загрузка завершена"],
    ["上传失败", "Upload failed", "アップロード失敗", "Échec du téléversement", "Upload fehlgeschlagen", "Ошибка загрузки"],
    ["转换失败", "Conversion failed", "変換失敗", "Échec de la conversion", "Konvertierung fehlgeschlagen", "Ошибка преобразования"],
    ["保存失败", "Save failed", "保存失敗", "Échec de l’enregistrement", "Speichern fehlgeschlagen", "Ошибка сохранения"],
    ["读取失败", "Read failed", "読み込み失敗", "Échec de la lecture", "Lesen fehlgeschlagen", "Ошибка чтения"],
    ["文件已删除", "File deleted", "ファイルを削除しました", "Fichier supprimé", "Datei gelöscht", "Файл удалён"],
    ["已移入媒体库", "Moved to library", "ライブラリへ移動しました", "Déplacé vers la bibliothèque", "In Bibliothek verschoben", "Перемещено в библиотеку"],
    ["媒体文件已删除", "Media deleted", "メディアを削除しました", "Média supprimé", "Medium gelöscht", "Медиафайл удалён"],
    ["已保存到媒体库", "Saved to library", "ライブラリに保存しました", "Enregistré dans la bibliothèque", "In Bibliothek gespeichert", "Сохранено в библиотеку"],
    ["地址已复制", "Address copied", "アドレスをコピーしました", "Adresse copiée", "Adresse kopiert", "Адрес скопирован"],
    ["配色已应用", "Color applied", "配色を適用しました", "Couleur appliquée", "Farbe angewendet", "Цвет применён"],
    ["已退出登录", "Signed out", "ログアウトしました", "Déconnecté", "Abgemeldet", "Выход выполнен"],
    ["登录", "Sign in", "ログイン", "Connexion", "Anmelden", "Войти"],
    ["退出登录", "Sign out", "ログアウト", "Déconnexion", "Abmelden", "Выйти"],
    ["需要登录", "Sign in required", "ログインが必要です", "Connexion requise", "Anmeldung erforderlich", "Требуется вход"],
    ["用户名", "Username", "ユーザー名", "Nom d’utilisateur", "Benutzername", "Имя пользователя"],
    ["密码", "Password", "パスワード", "Mot de passe", "Passwort", "Пароль"],
    ["登录中", "Signing in", "ログイン中", "Connexion…", "Anmelden…", "Вход…"],
    ["账号与权限", "Account & access", "アカウントと権限", "Compte et accès", "Konto & Rechte", "Аккаунт и доступ"],
    ["角色", "Role", "ロール", "Rôle", "Rolle", "Роль"],
    ["管理员", "Admin", "管理者", "Administrateur", "Administrator", "Администратор"],
    ["编辑", "Editor", "編集者", "Éditeur", "Bearbeiter", "Редактор"],
    ["只读", "Read only", "読み取り専用", "Lecture seule", "Nur lesen", "Только чтение"],
    ["写权限", "Write access", "書き込み権限", "Accès écriture", "Schreibzugriff", "Право записи"],
    ["允许", "Allowed", "許可", "Autorisé", "Erlaubt", "Разрешено"],
    ["用户", "User", "ユーザー", "Utilisateur", "Benutzer", "Пользователь"],
    ["未登录", "Not signed in", "未ログイン", "Non connecté", "Nicht angemeldet", "Не выполнен вход"],
    ["当前地址", "Current address", "現在のアドレス", "Adresse actuelle", "Aktuelle Adresse", "Текущий адрес"],
    ["局域网地址", "LAN addresses", "LAN アドレス", "Adresses LAN", "LAN-Adressen", "Адреса LAN"],
    ["自动发现", "Discovery", "自動検出", "Découverte", "Erkennung", "Обнаружение"],
    ["文件统计", "Library stats", "ファイル統計", "Statistiques", "Dateistatistik", "Статистика"],
    ["上次扫描", "Last scan", "前回のスキャン", "Dernière analyse", "Letzter Scan", "Последнее сканирование"],
    ["外观 / 配色", "Appearance / colors", "外観 / 配色", "Apparence / couleurs", "Aussehen / Farben", "Внешний вид / цвета"],
    ["预设配色", "Presets", "プリセット", "Préréglages", "Voreinstellungen", "Пресеты"],
    ["自定义颜色", "Custom color", "カスタムカラー", "Couleur personnalisée", "Eigene Farbe", "Свой цвет"],
    ["恢复默认", "Reset", "既定に戻す", "Réinitialiser", "Zurücksetzen", "Сбросить"],
    ["莫奈取色", "Monet colors", "Monet カラー", "Couleurs Monet", "Monet-Farben", "Цвета Monet"],
    ["跟随系统", "Follow system", "システムに従う", "Suivre le système", "System folgen", "Следовать системе"],
    ["APK 专属", "APK only", "APK 限定", "APK uniquement", "Nur APK", "Только APK"],
    ["仅 APK", "APK only", "APK のみ", "APK uniquement", "Nur APK", "Только APK"],
    ["设备不支持", "Unsupported on this device", "この端末は非対応", "Non pris en charge", "Nicht unterstützt", "Не поддерживается"],
    ["安全", "Security", "安全", "Sécurité", "Sicherheit", "Безопасность"],
    ["传输", "Transport", "通信", "Transport", "Übertragung", "Передача"],
    ["明文", "plaintext", "平文", "en clair", "Klartext", "открытый текст"],
    ["网页", "Web", "Web", "Web", "Web", "Web"],
    ["安卓", "Android", "Android", "Android", "Android", "Android"],
    ["账号", "Account", "アカウント", "Compte", "Konto", "Аккаунт"],
    ["版本", "Version", "バージョン", "Version", "Version", "Версия"],
    ["当前服务器", "Current server", "現在のサーバー", "Serveur actuel", "Aktueller Server", "Текущий сервер"],
    ["切换服务器", "Switch server", "サーバー切替", "Changer de serveur", "Server wechseln", "Сменить сервер"],
    ["重新搜索服务器", "Search again", "サーバーを再検索", "Rechercher à nouveau", "Server erneut suchen", "Искать сервер снова"],
    ["手机与安卓客户端", "Phone & Android app", "スマホと Android", "Téléphone et Android", "Telefon & Android", "Телефон и Android"],
    ["下载 APK", "Download APK", "APK をダウンロード", "Télécharger l’APK", "APK herunterladen", "Скачать APK"],
    ["访问说明", "Access notes", "アクセス説明", "Notes d’accès", "Zugriffshinweise", "Примечания"],
    ["发现协议", "Discovery protocol", "検出プロトコル", "Protocole de découverte", "Erkennungsprotokoll", "Протокол обнаружения"],
    ["没有这个页面", "Page not found", "ページが見つかりません", "Page introuvable", "Seite nicht gefunden", "Страница не найдена"],
    ["回到资料库", "Back to library", "ライブラリへ戻る", "Retour à la bibliothèque", "Zur Bibliothek", "В библиотеку"],
    ["全部文件夹", "All folders", "すべてのフォルダ", "Tous les dossiers", "Alle Ordner", "Все папки"],
    ["未标注作者", "Unknown artist", "作者不明", "Artiste inconnu", "Unbekannter Künstler", "Неизвестный исполнитель"],
    ["未标注专辑", "Unknown album", "アルバム不明", "Album inconnu", "Unbekanntes Album", "Неизвестный альбом"],
    ["年份未知", "Year unknown", "年不明", "Année inconnue", "Jahr unbekannt", "Год неизвестен"],
    ["尺寸未知", "Size unknown", "サイズ不明", "Taille inconnue", "Größe unbekannt", "Размер неизвестен"],
    ["未知曲目", "Unknown track", "不明な曲", "Piste inconnue", "Unbekannter Titel", "Неизвестный трек"],
    ["下载原图", "Download original", "元画像をダウンロード", "Télécharger l’original", "Original laden", "Скачать оригинал"],
    ["下载音频", "Download audio", "音声をダウンロード", "Télécharger l’audio", "Audio laden", "Скачать аудио"],
    ["关闭查看器", "Close viewer", "ビューアを閉じる", "Fermer la visionneuse", "Betrachter schließen", "Закрыть просмотр"],
    ["关闭正在播放", "Close player", "プレイヤーを閉じる", "Fermer le lecteur", "Player schließen", "Закрыть плеер"],
    ["上一首", "Previous", "前へ", "Précédent", "Zurück", "Назад"],
    ["下一首", "Next", "次へ", "Suivant", "Weiter", "Вперёд"],
    ["上一张", "Previous", "前の画像", "Précédente", "Vorheriges", "Предыдущее"],
    ["下一张", "Next", "次の画像", "Suivante", "Nächstes", "Следующее"],
    ["播放全部", "Play all", "すべて再生", "Tout lire", "Alle abspielen", "Играть всё"],
    ["查看图像", "View images", "画像を見る", "Voir les images", "Bilder ansehen", "Смотреть изображения"],
    ["查看歌词", "View lyrics", "歌詞を見る", "Voir les paroles", "Songtext ansehen", "Смотреть текст"],
    ["停止播放", "Stop playback", "再生停止", "Arrêter la lecture", "Wiedergabe stoppen", "Остановить"],
    ["文件工具", "File tools", "ファイルツール", "Outils fichiers", "Dateiwerkzeuge", "Инструменты"],
    ["添加 MIDI 文件", "Add MIDI file", "MIDI ファイルを追加", "Ajouter un MIDI", "MIDI hinzufügen", "Добавить MIDI"],
    ["选择 MIDI", "Choose MIDI", "MIDI を選択", "Choisir un MIDI", "MIDI wählen", "Выбрать MIDI"],
    ["钢琴卷帘", "Piano roll", "ピアノロール", "Piano roll", "Klavierrolle", "Пиано-ролл"],
    ["音符", "Notes", "音符", "Notes", "Noten", "Ноты"],
    ["等待选择", "Waiting", "選択待ち", "En attente", "Warten", "Ожидание"],
    ["没有可转换的音频", "No audio to convert", "変換できる音声がありません", "Aucun audio à convertir", "Kein Audio vorhanden", "Нет аудио"],
    ["无法读取源音频", "Cannot read source audio", "元音声を読み込めません", "Impossible de lire l’audio source", "Quellaudio nicht lesbar", "Не удалось прочитать аудио"],
    ["编码器未加载", "Encoder not loaded", "エンコーダ未読込", "Encodeur non chargé", "Encoder nicht geladen", "Кодек не загружен"],
    ["添加 MIDI", "Add MIDI", "MIDI を追加", "Ajouter MIDI", "MIDI hinzufügen", "Добавить MIDI"],
    ["上传失败。", "Upload failed.", "アップロードに失敗しました。", "Échec du téléversement.", "Upload fehlgeschlagen.", "Ошибка загрузки."],
    ["文件已删除。", "File deleted.", "ファイルを削除しました。", "Fichier supprimé.", "Datei gelöscht.", "Файл удалён."],
    ["已移入媒体库。", "Moved to library.", "ライブラリへ移動しました。", "Déplacé vers la bibliothèque.", "In Bibliothek verschoben.", "Перемещено в библиотеку."],
    ["转换完成", "Conversion complete", "変換完了", "Conversion terminée", "Konvertierung fertig", "Преобразование завершено"],
    ["上传连接中断。", "Upload connection lost.", "アップロード接続が切れました。", "Connexion interrompue.", "Upload-Verbindung verloren.", "Соединение прервано."],
    ["个文件夹", "folders", "フォルダ", "dossiers", "Ordner", "папок"],
    ["张图像", "images", "画像", "images", "Bilder", "изображений"],
    ["首音乐", "tracks", "曲", "pistes", "Titel", "треков"],
    ["个文件", "files", "ファイル", "fichiers", "Dateien", "файлов"],
    ["个媒体", "media items", "メディア", "médias", "Medien", "медиа"],
    ["首", "tracks", "曲", "pistes", "Titel", "треков"],
    ["张", "images", "枚", "images", "Bilder", "шт."],
    ["项", "items", "項目", "éléments", "Einträge", "элементов"],
    ["正在播放", "Now playing", "再生中", "Lecture en cours", "Wird abgespielt", "Сейчас играет"],
  ];

  const map = {};
  for (const [cn, en, ja, fr, de, ru] of TERMS) {
    map.en = map.en || {};
    map.ja = map.ja || {};
    map.fr = map.fr || {};
    map.de = map.de || {};
    map.ru = map.ru || {};
    map.en[cn] = en; map.ja[cn] = ja; map.fr[cn] = fr; map.de[cn] = de; map.ru[cn] = ru;
  }
  const ordered = {};
  for (const lang of ['en', 'ja', 'fr', 'de', 'ru']) {
    ordered[lang] = Object.keys(map[lang]).sort((a, b) => b.length - a.length).map((key) => [key, map[lang][key]]);
  }

  const skipSelector = '[data-no-i18n], script, style, textarea, code, pre, .file-main, .track-name, .photo-caption .name, #viewer-title, #np-title, #np-artist, #np-album, #mid-title';
  let current = 'zh';
  let translating = false;
  const originalText = new WeakMap();
  const originalAttrs = new WeakMap();

  function translateText(text, lang = current) {
    if (lang === 'zh' || !text) return text;
    let out = String(text);
    for (const [cn, value] of ordered[lang] || []) {
      if (out.includes(cn)) out = out.split(cn).join(value);
    }
    return out;
  }

  function shouldSkip(node) {
    const el = node.nodeType === 1 ? node : node.parentElement;
    return !el || Boolean(el.closest(skipSelector));
  }

  function translateDOM(root = document.body) {
    if (current === 'zh' || !root) return;
    translating = true;
    try {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const nodes = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);
      for (const node of nodes) {
        if (shouldSkip(node)) continue;
        const raw = node.nodeValue;
        if (!raw || !/[\u4e00-\u9fff]/.test(raw)) continue;
        const leading = raw.match(/^\s*/)?.[0] || '';
        const trailing = raw.match(/\s*$/)?.[0] || '';
        const body = raw.slice(leading.length, raw.length - trailing.length);
        const next = translateText(body);
        if (next !== body) {
          if (!originalText.has(node)) originalText.set(node, raw);
          node.nodeValue = leading + next + trailing;
        }
      }
      for (const el of root.querySelectorAll('[placeholder], [title], [aria-label], [alt]')) {
        if (shouldSkip(el)) continue;
        for (const attr of ['placeholder', 'title', 'aria-label', 'alt']) {
          const value = el.getAttribute(attr);
          if (!value || !/[\u4e00-\u9fff]/.test(value)) continue;
          const next = translateText(value);
          if (next !== value) {
            let attrs = originalAttrs.get(el);
            if (!attrs) { attrs = {}; originalAttrs.set(el, attrs); }
            if (!(attr in attrs)) attrs[attr] = value;
            el.setAttribute(attr, next);
          }
        }
      }
    } finally {
      translating = false;
    }
  }

  function restoreDOM() {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      const original = originalText.get(node);
      if (original != null) { node.nodeValue = original; originalText.delete(node); }
    }
    for (const el of document.body.querySelectorAll('[placeholder], [title], [aria-label], [alt]')) {
      const attrs = originalAttrs.get(el);
      if (!attrs) continue;
      for (const [attr, value] of Object.entries(attrs)) el.setAttribute(attr, value);
      originalAttrs.delete(el);
    }
  }

  function setLanguage(lang) {
    if (!LANGUAGES[lang]) lang = 'zh';
    restoreDOM();
    current = lang;
    try { localStorage.setItem('efmdLang', lang); } catch {}
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : lang;
    const select = document.getElementById('lang-select');
    if (select) select.value = lang;
    document.body.dataset.lang = lang;
    document.querySelectorAll('[data-language-ai]').forEach((el) => { el.hidden = !LANGUAGES[lang].ai; });
    if (lang !== 'zh') translateDOM(document.body);
    window.dispatchEvent(new CustomEvent('efmd:language', { detail: { lang } }));
  }

  function init() {
    let saved = 'zh';
    try { saved = localStorage.getItem('efmdLang') || 'zh'; } catch {}
    if (!LANGUAGES[saved]) saved = 'zh';
    const select = document.getElementById('lang-select');
    if (select) {
      select.value = saved;
      select.addEventListener('change', () => setLanguage(select.value));
    }
    current = saved;
    document.documentElement.lang = saved === 'zh' ? 'zh-CN' : saved;
    document.body.dataset.lang = saved;
    document.querySelectorAll('[data-language-ai]').forEach((el) => { el.hidden = !LANGUAGES[saved].ai; });
    if (saved !== 'zh') translateDOM(document.body);
    new MutationObserver((mutations) => {
      if (translating) return;
      for (const mutation of mutations) {
        if (mutation.type === 'characterData') {
          const node = mutation.target;
          if (node.nodeType === 3 && !shouldSkip(node) && /[\u4e00-\u9fff]/.test(node.nodeValue || '')) {
            const raw = node.nodeValue;
            const leading = raw.match(/^\s*/)?.[0] || '';
            const trailing = raw.match(/\s*$/)?.[0] || '';
            const body = raw.slice(leading.length, raw.length - trailing.length);
            const next = translateText(body);
            if (next !== body) {
              if (!originalText.has(node)) originalText.set(node, raw);
              node.nodeValue = leading + next + trailing;
            }
          }
          continue;
        }
        for (const node of mutation.addedNodes) {
          if (node.nodeType === 1 || node.nodeType === 3) translateDOM(node.nodeType === 1 ? node : node.parentElement || document.body);
        }
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  global.EFMD_I18N = { LANGUAGES, current: () => current, setLanguage, translateDOM, translateText, init };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})(window);
