<?php
/**
 * news.php - Server-Side Rendering for Facebook & Social Media Bots
 * 
 * This script detects if the visitor is a social media bot (Facebook, Twitter, etc.)
 * and serves a page with proper Open Graph meta tags fetched from the API.
 * Regular users are redirected to news-detail.html
 */

// ─────────────────────────────────────────────────────────────────────────────
// CONFIGURATION
// ─────────────────────────────────────────────────────────────────────────────
$API_BASE_URL = 'https://globaltimesbd.com';
$SITE_NAME    = 'Global Times BD';
$SITE_URL     = 'https://globaltimesbd.com';
$DEFAULT_IMAGE = 'https://globaltimesbd.com/logo/logo.png';
$DEFAULT_TITLE = 'Global Times BD - Independent Journalism';
$DEFAULT_DESC  = 'Latest news and updates from Bangladesh and around the world.';

// ─────────────────────────────────────────────────────────────────────────────
// DETECT NEWS ID FROM URL
// URL patterns supported:
//   /news/123
//   /news/123/some-slug
//   /news.php?id=123
// ─────────────────────────────────────────────────────────────────────────────
$newsId = null;

// Try from query string first (?id=123)
if (!empty($_GET['id']) && is_numeric($_GET['id'])) {
    $newsId = (int)$_GET['id'];
}

// Try extracting from the REQUEST_URI path (e.g. /news/123 or /news/123/slug)
if (!$newsId) {
    $requestUri = $_SERVER['REQUEST_URI'] ?? '';
    if (preg_match('#/news/(\d+)#', $requestUri, $matches)) {
        $newsId = (int)$matches[1];
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// BOT DETECTION
// ─────────────────────────────────────────────────────────────────────────────
function isSocialBot() {
    $userAgent = strtolower($_SERVER['HTTP_USER_AGENT'] ?? '');
    $bots = [
        'facebookexternalhit',
        'facebot',
        'twitterbot',
        'linkedinbot',
        'whatsapp',
        'telegrambot',
        'slackbot',
        'discordbot',
        'vkshare',
        'ia_archiver',
        'baiduspider',
        'googlebot',
        'bingbot',
        'yandexbot',
        'embedly',
        'outbrain',
        'pinterest',
        'developers.google.com/+/web/snippet',
        'applebot',
    ];
    foreach ($bots as $bot) {
        if (strpos($userAgent, $bot) !== false) {
            return true;
        }
    }
    return false;
}

// ─────────────────────────────────────────────────────────────────────────────
// REDIRECT REGULAR USERS TO news-detail.html
// ─────────────────────────────────────────────────────────────────────────────
if (!isSocialBot() && $newsId) {
    $redirectUrl = '/news-detail.html?id=' . $newsId;
    header('Location: ' . $redirectUrl, true, 302);
    exit;
}

if (!isSocialBot() && !$newsId) {
    header('Location: /', true, 302);
    exit;
}

// ─────────────────────────────────────────────────────────────────────────────
// FETCH NEWS DATA FROM API (for bots)
// ─────────────────────────────────────────────────────────────────────────────
$title       = $DEFAULT_TITLE;
$description = $DEFAULT_DESC;
$image       = $DEFAULT_IMAGE;
$url         = $SITE_URL;
$newsFound   = false;

if ($newsId) {
    // Read language parameter — default to Bangla (bn) since this is a Bangla news site
    $lang = 'bn';
    if (!empty($_GET['lang']) && in_array($_GET['lang'], ['bn', 'en'])) {
        $lang = $_GET['lang'];
    }

    $apiUrl = $API_BASE_URL . '/api/news/' . $newsId . '?lang=' . urlencode($lang);
    
    $ctx = stream_context_create([
        'http' => [
            'timeout'        => 8,
            'ignore_errors'  => true,
            'user_agent'     => 'Mozilla/5.0 (compatible; GlobalTimesBD-Bot/1.0)',
            'header'         => "Accept: application/json\r\n",
        ],
        'ssl' => [
            'verify_peer'      => false,
            'verify_peer_name' => false,
        ]
    ]);
    
    $response = @file_get_contents($apiUrl, false, $ctx);
    
    if ($response !== false) {
        $news = json_decode($response, true);
        
        if ($news && !empty($news['title'])) {
            $newsFound   = true;
            $title       = htmlspecialchars($news['title'], ENT_QUOTES, 'UTF-8');
            $description = htmlspecialchars(
                !empty($news['summary']) ? $news['summary'] : strip_tags(substr($news['content'] ?? '', 0, 200)),
                ENT_QUOTES, 'UTF-8'
            );
            
            // Build canonical URL
            $slug = strtolower(preg_replace('/[^a-zA-Z0-9\x{0980}-\x{09FF}]+/u', '-', $news['title']));
            $slug = trim($slug, '-');
            $url  = $SITE_URL . '/news/' . $newsId . '/' . $slug;
            
            // Build image URL
            $rawImage = $news['imageUrl'] ?? '';
            if (!empty($rawImage) && $rawImage !== 'null') {
                if (preg_match('/^(http|https):\/\//i', $rawImage)) {
                    $image = $rawImage;
                } elseif (stripos($rawImage, 'uploads/') !== false) {
                    $image = $API_BASE_URL . '/' . ltrim($rawImage, '/');
                } else {
                    $image = $API_BASE_URL . '/Uploads/Images/' . ltrim($rawImage, '/');
                }
            }
        }
    }
    
    // If news not found in API → return 404
    if (!$newsFound) {
        http_response_code(404);
        echo '<!DOCTYPE html><html><head><title>404 - News Not Found</title></head><body>';
        echo '<h1>404 - News Not Found</h1>';
        echo '<p>The news article you are looking for does not exist.</p>';
        echo '<a href="/">Go to Homepage</a>';
        echo '</body></html>';
        exit;
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// OUTPUT HTML WITH OPEN GRAPH META TAGS
// ─────────────────────────────────────────────────────────────────────────────
http_response_code(200);
header('Content-Type: text/html; charset=UTF-8');
header('Cache-Control: public, max-age=300'); // Cache for 5 minutes
?>
<!DOCTYPE html>
<html lang="bn">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">

    <!-- Primary Meta Tags -->
    <title><?php echo $title; ?> | <?php echo $SITE_NAME; ?></title>
    <meta name="title" content="<?php echo $title; ?>">
    <meta name="description" content="<?php echo $description; ?>">

    <!-- Open Graph / Facebook -->
    <meta property="og:type"        content="article">
    <meta property="og:site_name"   content="<?php echo $SITE_NAME; ?>">
    <meta property="og:url"         content="<?php echo htmlspecialchars($url, ENT_QUOTES, 'UTF-8'); ?>">
    <meta property="og:title"       content="<?php echo $title; ?>">
    <meta property="og:description" content="<?php echo $description; ?>">
    <meta property="og:image"       content="<?php echo htmlspecialchars($image, ENT_QUOTES, 'UTF-8'); ?>">
    <meta property="og:image:width"  content="1200">
    <meta property="og:image:height" content="630">
    <meta property="og:locale"      content="bn_BD">

    <!-- Twitter Card -->
    <meta name="twitter:card"        content="summary_large_image">
    <meta name="twitter:title"       content="<?php echo $title; ?>">
    <meta name="twitter:description" content="<?php echo $description; ?>">
    <meta name="twitter:image"       content="<?php echo htmlspecialchars($image, ENT_QUOTES, 'UTF-8'); ?>">

    <!-- Canonical URL -->
    <link rel="canonical" href="<?php echo htmlspecialchars($url, ENT_QUOTES, 'UTF-8'); ?>">

    <!-- Redirect regular browsers quickly -->
    <?php if ($newsId): ?>
    <meta http-equiv="refresh" content="0;url=/news-detail.html?id=<?php echo $newsId; ?>">
    <?php endif; ?>

    <style>
        body { font-family: Arial, sans-serif; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; background: #f5f5f5; }
        .loading { text-align: center; color: #333; }
        .loading h2 { color: #c0392b; }
        a { color: #c0392b; }
    </style>
</head>
<body>
    <div class="loading">
        <h2>Global Times BD</h2>
        <p>Loading article...</p>
        <?php if ($newsId): ?>
        <p><a href="/news-detail.html?id=<?php echo $newsId; ?>">Click here if not redirected</a></p>
        <?php else: ?>
        <p><a href="/">Go to Homepage</a></p>
        <?php endif; ?>
    </div>
</body>
</html>
