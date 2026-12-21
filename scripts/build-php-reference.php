<?php

declare(strict_types=1);

/*
 * Runs the PHP package, particle-academy/fancy-seo, over a broad set of inputs
 * and writes what it answers to tests/fixtures/php-reference.json. The suite
 * holds this port to those answers byte for byte.
 *
 *   php scripts/build-php-reference.php <path to a fancy-seo checkout with vendor/>
 *
 * Never edit the fixture by hand, and never write an expected value from this
 * port's own output.
 *
 * Inputs are stored in this port's vocabulary (siteName, siteUrl, ...) and
 * translated to the PHP one here, so both sides are driven by the same rows.
 */

use FancySeo\Console\ValidateCommand;
use FancySeo\FancySeo;
use FancySeo\FancySeoServiceProvider;
use FancySeo\Http\Controllers\SeoController;
use FancySeo\JsonLd;
use FancySeo\SitemapBuilder;
use Illuminate\Contracts\Console\Kernel as ConsoleKernel;
use Illuminate\Contracts\Http\Kernel as HttpKernel;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Bootstrap\LoadConfiguration;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Routing\RouteCollection;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Blade;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\View;
use Illuminate\Support\Str;

$source = $argv[1] ?? '';
if (! is_file($source.'/vendor/autoload.php')) {
    fwrite(STDERR, "Pass the path of a fancy-seo checkout that has its vendor directory.\n");
    exit(1);
}
require $source.'/vendor/autoload.php';

// A bare Laravel application in the temp directory; nothing is written to the checkout.
$base = sys_get_temp_dir().DIRECTORY_SEPARATOR.'fancy-seo-js-reference';
foreach (['app', 'config', 'bootstrap/cache', 'storage/framework/views', 'storage/framework/sessions', 'storage/logs'] as $dir) {
    if (! is_dir($base.'/'.$dir)) {
        mkdir($base.'/'.$dir, 0777, true);
    }
}
file_put_contents($base.'/.env', '');
file_put_contents($base.'/composer.json', '{"autoload":{"psr-4":{"App\\\\":"app/"}}}');

$app = Application::configure(basePath: $base)
    ->withProviders([FancySeoServiceProvider::class], withBootstrapProviders: false)
    ->withMiddleware(static function (Middleware $middleware): void {})
    ->withExceptions(static function (Exceptions $exceptions): void {})
    ->create();
$app->afterBootstrapping(LoadConfiguration::class, function (Application $app): void {
    $app['env'] = 'testing';
    foreach ([
        'app.env' => 'testing',
        'app.key' => 'base64:'.base64_encode(str_repeat('k', 32)),
        'app.url' => '',
        'app.name' => '',
        'cache.default' => 'array',
        'session.driver' => 'array',
        'logging.default' => 'null',
        'fancy-seo.routes.markdown' => true,
    ] as $key => $value) {
        $app['config']->set($key, $value);
    }
});
$app->make(ConsoleKernel::class)->bootstrap();

// Packagist serves the view with LF. A Windows checkout can hold it with CRLF,
// and Blade would print that, so render an LF copy.
@mkdir($base.'/views/components', 0777, true);
file_put_contents($base.'/views/components/head.blade.php', str_replace("\r\n", "\n", (string) file_get_contents($source.'/resources/views/components/head.blade.php')));
View::replaceNamespace('fancy-seo', $base.'/views');

const CONFIG = [
    'siteName' => 'site_name', 'siteUrl' => 'url', 'title' => 'title', 'description' => 'description',
    'image' => 'image', 'imageAlt' => 'image_alt', 'imageWidth' => 'image_width', 'imageHeight' => 'image_height',
    'imageType' => 'image_type', 'locale' => 'locale', 'type' => 'type', 'twitterSite' => 'twitter_site',
    'themeColor' => 'theme_color', 'robots' => 'robots', 'noindexRobots' => 'noindex_robots',
    'noindexRoutes' => 'noindex_routes', 'nonce' => 'csp_nonce',
];
$fresh = config('fancy-seo');

/** A FancySeo configured from this port's options. @param array<string,mixed> $options */
$make = function (array $options) use ($fresh, $app): FancySeo {
    // The defaults the two packages share; the site's own name and URL have none.
    config()->set('fancy-seo', array_replace($fresh, ['site_name' => null, 'url' => null]));
    foreach ($options as $key => $value) {
        config()->set('fancy-seo.'.CONFIG[$key], $value);
    }
    $seo = new FancySeo;
    $app->instance(FancySeo::class, $seo);

    return $seo;
};

/** @param array<string,mixed> $partial @return array<string,mixed> */
$partial = function (array $partial): array {
    $out = [];
    foreach ($partial as $key => $value) {
        $out[match ($key) {
            'siteName' => 'site_name', 'siteUrl' => 'url', default => $key
        }] = $value;
    }

    return $out;
};

$request = function (string $target, ?string $route = null, array $params = []): Request {
    $request = new Request(server: [
        'REQUEST_METHOD' => 'GET', 'REQUEST_URI' => $target, 'HTTP_HOST' => 'ignored.example', 'HTTPS' => 'on',
    ]);
    if ($route !== null) {
        $request->setRouteResolver(fn () => new class($route, $params)
        {
            public function __construct(private string $name, private array $params) {}

            public function getName(): string
            {
                return $this->name;
            }

            public function parameters(): array
            {
                return $this->params;
            }
        });
    }

    return $request;
};

$hostile = [
    'plain' => 'react-fancy primitives',
    'empty' => '',
    'zero' => '0',
    'spaces' => '   ',
    'quotes' => '"double" and \'single\' and `tick`',
    'breakout' => '"><script>alert(1)</script><meta x="',
    'script close' => '</script><script>alert(1)</script>',
    'script close, odd case' => '</ScRiPt ><!--<script>-->',
    'title close' => '</title><svg onload=alert(1)>',
    'cdata' => ']]><x/><![CDATA[',
    'ampersands' => 'a & b &amp; c &#39; &lt; &notanentity; &',
    'javascript url' => 'javascript:alert(document.cookie)',
    'data url' => 'data:text/html,<script>alert(1)</script>',
    'controls' => "a\x00b\x01c\x08d\x09e\x0Af\x0Bg\x0Ch\x0Di\x1Bj\x1Fk\x7Fl",
    'c1 and nbsp' => "a\u{80}b\u{85}c\u{A0}d\u{AD}e",
    'line separators' => "a\u{2028}b\u{2029}c",
    'backslashes' => 'C:\\temp\\new \\u003c \\n',
    'slashes' => 'a/b//c///d',
    'latin' => 'Crème brûlée à la façon de Zoë — “déjà vu”',
    'japanese' => '日本語のタイトルです',
    'burmese' => 'မြန်မာဘာသာ',
    'arabic with marks' => "\u{202E}العربية\u{202C}",
    'emoji' => "\u{1F469}\u{200D}\u{1F4BB} ships \u{1F680}",
    'combining' => "e\u{301} n\u{303}",
    'noncharacters' => "a\u{FFFE}b\u{FFFF}c\u{10FFFF}\u{FEFF}\u{FFFD}",
    'blade' => '{{ $x }} {!! $y !!} @if(1) <?php echo 1 ?>',
    'template' => '${x} $& $1 $$ %s',
    'long' => str_repeat('long text & more ', 60),
    'long non-latin' => str_repeat('長い文', 100),
];

// -- resolution and the head block -----------------------------------------

$site = ['siteName' => 'Example', 'siteUrl' => 'https://example.com'];
$heads = [];
$head = function (string $name, array $case) use (&$heads, $make, $partial, $request): void {
    $case += ['options' => [], 'target' => '/page'];
    $seo = $make($case['options']);
    config()->set('fancy-seo.routes.llms', isset($case['llmsTxt']));
    if (isset($case['defaults'])) {
        $seo->defaults($partial($case['defaults']));
    }
    if (isset($case['noindexRoutes'])) {
        $seo->noindexRoutes($case['noindexRoutes']);
    }
    foreach ($case['routes'] ?? [] as $route => $value) {
        $seo->route($route, $partial($value));
    }
    foreach ($case['resolvers'] ?? [] as $value) {
        $seo->resolveUsing(fn () => $partial($value));
    }
    if (isset($case['seo'])) {
        $seo->for($partial($case['seo']));
    }
    $data = $seo->forRequest($request($case['target'], $case['route'] ?? null));
    $heads[] = ['name' => $name] + $case + [
        'data' => $data->toArray(),
        'html' => Blade::render('<x-fancy-seo::head :seo="$seo" :nonce="$nonce" />', ['seo' => $data, 'nonce' => $case['nonce'] ?? null]),
    ];
};

$head('nothing configured', []);
$head('a site and nothing else', ['options' => $site]);
$head('everything set', ['options' => $site + [
    'title' => 'Home', 'description' => 'The tagline.', 'image' => '/og.png', 'imageAlt' => 'Card', 'imageWidth' => 1200,
    'imageHeight' => 630, 'imageType' => 'image/png', 'locale' => 'pt_BR', 'type' => 'article', 'twitterSite' => '@example',
    'themeColor' => '#0af', 'robots' => 'index', 'nonce' => 'abc123',
], 'llmsTxt' => true, 'seo' => [
    'keywords' => ['a', 'b & c'], 'twitterCard' => 'summary',
    'jsonLd' => [JsonLd::website('Example', 'https://example.com/'), JsonLd::organization('Example', 'https://example.com/')],
]]);
$head('a trailing slash on the site url', ['options' => ['siteUrl' => 'https://example.com///'], 'llmsTxt' => true]);
$head('layers override in order and jsonLd accumulates', [
    'options' => $site + ['title' => 'config', 'description' => 'config', 'locale' => 'en_GB'],
    'defaults' => ['title' => 'defaults', 'description' => 'defaults', 'type' => 'article', 'jsonLd' => [['@type' => 'A', '@context' => 'x']]],
    'route' => 'p.show',
    'routes' => ['p.show' => ['title' => 'route', 'description' => 'route', 'jsonLd' => [['@type' => 'B', '@context' => 'x']]], 'other' => ['title' => 'never']],
    'resolvers' => [['title' => 'resolver 1', 'image' => 'r1.png'], ['title' => 'resolver 2', 'jsonLd' => [['@type' => 'C', '@context' => 'x']]]],
    'seo' => ['title' => 'request', 'jsonLd' => [['@type' => 'D', '@context' => 'x']]],
]);
$head('defaults() replaces jsonLd rather than adding to it', [
    'options' => $site,
    'defaults' => ['jsonLd' => [['@type' => 'A', '@context' => 'x']]],
    'seo' => ['jsonLd' => []],
]);
$head('a null clears what a lower layer set', [
    'options' => $site + ['title' => 'T', 'description' => 'D', 'image' => '/i.png', 'imageAlt' => 'config alt', 'twitterSite' => '@x', 'themeColor' => '#fff', 'type' => 'article', 'locale' => 'de_DE'],
    'defaults' => ['jsonLd' => [['@type' => 'A', '@context' => 'x']], 'keywords' => ['k'], 'twitterCard' => 'app'],
    'seo' => array_fill_keys(['title', 'description', 'image', 'imageAlt', 'twitterSite', 'themeColor', 'type', 'locale', 'jsonLd', 'keywords', 'twitterCard', 'robots', 'siteName', 'canonical', 'noindex'], null),
]);
$head('empty strings are values', [
    'options' => $site + ['title' => 'T', 'description' => 'D', 'image' => '/i.png'],
    'seo' => ['title' => '', 'description' => '', 'image' => '', 'type' => '', 'locale' => '', 'canonical' => '', 'robots' => ''],
]);
$head('a page image keeps the configured size and alt', [
    'options' => $site + ['image' => '/default.png', 'imageAlt' => 'Default', 'imageWidth' => 1200, 'imageHeight' => 630, 'imageType' => 'image/png'],
    'seo' => ['image' => '/square.jpg'],
]);
$head('sizes of zero are left out', ['options' => $site, 'seo' => ['image' => '/i.png', 'imageWidth' => 0, 'imageHeight' => 0]]);
$head('keywords as one string', ['options' => $site, 'seo' => ['keywords' => 'a, b']]);
$head('noindex on', ['options' => $site, 'seo' => ['noindex' => true, 'robots' => 'index']]);
$head('noindex on, own directive', ['options' => $site + ['noindexRobots' => 'none'], 'seo' => ['noindex' => true]]);
$head('noindex by route', ['options' => $site + ['noindexRoutes' => ['admin.*']], 'route' => 'admin.users']);
$head('noindex by route added later', ['options' => $site + ['noindexRoutes' => ['admin.*']], 'noindexRoutes' => ['auth.*'], 'route' => 'auth.login']);
$head('noindex false beats the route pattern', ['options' => $site + ['noindexRoutes' => ['admin.*']], 'route' => 'admin.help', 'seo' => ['noindex' => false]]);
$head('a robots directive a page sets', ['options' => $site, 'seo' => ['robots' => 'index, nosnippet']]);
$head('a resolver moves the site url', ['options' => $site, 'llmsTxt' => true, 'seo' => ['siteUrl' => 'https://other.example/', 'image' => 'x.png']]);
$head('a hostile nonce', ['options' => $site, 'nonce' => '"><script>alert(1)</script>', 'seo' => ['jsonLd' => [['@type' => 'A', '@context' => 'x']]]]);
$head('a nonce of zero is no nonce', ['options' => $site, 'nonce' => '0', 'seo' => ['jsonLd' => [['@type' => 'A', '@context' => 'x']]]]);
$head('the call beats the configured nonce', ['options' => $site + ['nonce' => 'config'], 'nonce' => 'call', 'seo' => ['jsonLd' => [['@type' => 'A', '@context' => 'x']]]]);

foreach (['/i.png', 'i.png', '//cdn.example/i.png', '///i.png', 'http://cdn.example/i.png', 'https://cdn.example/i.png', 'HTTPS://cdn.example/i.png', 'https:/i.png', 'data:image/png;base64,AAAA', 'javascript:alert(1)', '0', ' /i.png', "/i\n.png"] as $image) {
    $head('image '.json_encode($image, JSON_UNESCAPED_SLASHES), ['options' => $site, 'seo' => ['image' => $image]]);
}
foreach ($hostile as $label => $text) {
    $head("every field: {$label}", ['options' => ['siteUrl' => 'https://example.com'], 'nonce' => $text, 'seo' => [
        'title' => $text, 'description' => $text, 'canonical' => $text, 'image' => $text, 'imageAlt' => $text, 'imageType' => $text,
        'type' => $text, 'siteName' => $text, 'locale' => $text, 'robots' => $text, 'keywords' => [$text, $text],
        'twitterSite' => $text, 'themeColor' => $text, 'twitterCard' => $text,
        'jsonLd' => [['@context' => 'https://schema.org', '@type' => 'Thing', 'name' => $text, $text.'key' => [$text, [$text]]]],
    ]]);
}
$head('a very long page', ['options' => $site, 'seo' => ['title' => str_repeat('<é> ', 5000)]]);
foreach (['/', '', '/a', '/a/', '/a//', '//a', '//evil.example/x', '/a//b', '/a?q=1', '/a/?q=1#f', '/?q=/x/', '/a#f/', '/a%20b/', '/caf%C3%A9', '/%2e%2e/a', '/a/../b', '/a;b=1', "/'\"<>", '/0', '/a?b?c/', '/a:80/', 'https://ignored.example/x/y/?z', '/https://x.example/', '/%'] as $target) {
    $head("target {$target}", ['options' => $site, 'target' => $target]);
}

// -- JSON-LD ----------------------------------------------------------------

$encode = fn (mixed $node): string|false => json_encode($node, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG);
$jsonLd = [];
$node = function (string $builder, array $args, array $node) use (&$jsonLd, $encode): void {
    $jsonLd[] = ['builder' => $builder, 'args' => $args, 'json' => $encode($node)];
};
$without = fn (array $input): array => array_filter($input, fn ($v) => $v !== null);
foreach ([...$hostile, 'null' => null] as $text) {
    $t = $text ?? 'x';
    $u = $text;
    $node('website', [$without(['name' => $t, 'url' => $t, 'description' => $u, 'searchUrlTemplate' => $u])], JsonLd::website($t, $t, $u, $u));
    $node('organization', [$without(['name' => $t, 'url' => $t, 'logo' => $u, 'sameAs' => $u === null ? null : [$t, $t]])], JsonLd::organization($t, $t, $u, $u === null ? [] : [$t, $t]));
    $opts = $without(['description' => $u, 'applicationCategory' => $u, 'operatingSystem' => $u, 'softwareVersion' => $u, 'price' => $u, 'priceCurrency' => $u]);
    $node('softwareApplication', [['name' => $t, 'url' => $t] + $opts], JsonLd::softwareApplication($t, $t, $opts));
    $opts = $without(['license' => $u, 'description' => $u, 'programmingLanguage' => $u]);
    $node('softwareSourceCode', [['name' => $t, 'url' => $t, 'codeRepository' => $t] + $opts], JsonLd::softwareSourceCode($t, $t, $t, $opts));
    $opts = $without(['authorName' => $u, 'dateModified' => $u, 'datePublished' => $u, 'image' => $u, 'description' => $u]);
    $node('article', [['headline' => $t, 'url' => $t] + $opts], JsonLd::article($t, $t, $opts));
    $items = [['name' => $t, 'url' => $t], ['url' => '/b', 'name' => 'B']];
    $node('breadcrumbList', [$items], JsonLd::breadcrumbList($items));
    $items = [['question' => $t, 'answer' => $t], ['answer' => 'A', 'question' => 'Q']];
    $node('faqPage', [$items], JsonLd::faqPage($items));
    $steps = [$without(['image' => $u, 'name' => $t, 'text' => $t, 'url' => $u]), ['name' => 'Two', 'text' => 'Then.']];
    $node('howTo', [$without(['name' => $t, 'steps' => $steps, 'description' => $u])], JsonLd::howTo($t, $steps, $u));
    $node('collectionPage', [$without(['name' => $t, 'url' => $t, 'description' => $u])], JsonLd::collectionPage($t, $t, $u));
}
$node('organization', [['name' => 'N', 'url' => 'U', 'sameAs' => []]], JsonLd::organization('N', 'U', null, []));
$node('breadcrumbList', [[]], JsonLd::breadcrumbList([]));
$node('faqPage', [[]], JsonLd::faqPage([]));
$node('howTo', [['name' => 'N', 'steps' => []]], JsonLd::howTo('N', []));
$node('softwareApplication', [['name' => 'N', 'url' => 'U', 'price' => 0]], JsonLd::softwareApplication('N', 'U', ['price' => 0]));
$node('softwareApplication', [['name' => 'N', 'url' => 'U', 'price' => 19.9, 'priceCurrency' => 'EUR']], JsonLd::softwareApplication('N', 'U', ['price' => 19.9, 'priceCurrency' => 'EUR']));
$node('softwareApplication', [['name' => 'N', 'url' => 'U', 'priceCurrency' => 'EUR']], JsonLd::softwareApplication('N', 'U', ['priceCurrency' => 'EUR']));

// Values a host may put in its own node, as the head prints them.
$values = [];
foreach ([1, -1, 0, 12345678901234, 0.1, 19.99, -2.5, 1 / 3, 123456.789, true, false, null, [], [1, [2, [3]]], ['a' => ['b' => null]], 'x', '<!-- <script', "\u{2028}<\u{2029}>&'\""] as $value) {
    $values[] = ['value' => $value, 'json' => $encode($value)];
}

// -- sitemap ----------------------------------------------------------------

$sitemaps = [];
$sitemap = function (string $name, string $siteUrl, array $entries, array $disallow = []) use (&$sitemaps, $make): void {
    $seo = $make(['siteUrl' => $siteUrl]);
    config()->set('fancy-seo.robots_txt.disallow', $disallow);
    $seo->sitemap(function (SitemapBuilder $map) use ($entries): void {
        foreach ($entries as $e) {
            $map->add($e['path'], $e['priority'] ?? '0.5', $e['changefreq'] ?? 'weekly', $e['lastmod'] ?? null);
        }
    });
    $sitemaps[] = [
        'name' => $name, 'siteUrl' => $siteUrl, 'entries' => $entries, 'disallow' => $disallow,
        'urls' => $seo->sitemapUrls(),
        'xml' => (new SeoController($seo))->sitemap()->getContent(),
    ];
};
$sitemap('empty', 'https://example.com', []);
$sitemap('options', 'https://example.com/', [
    ['path' => '/', 'priority' => '1.0', 'changefreq' => 'daily'], ['path' => 'packages', 'priority' => '0.9'],
    ['path' => '/a', 'lastmod' => '2026-10-27'], ['path' => '/b', 'lastmod' => '2026-10-27T09:00:00+01:00', 'priority' => '0.8', 'changefreq' => 'never'],
    ['path' => '/c', 'lastmod' => ''], ['path' => '/d', 'lastmod' => '0'],
]);
$paths = ['', '/', '//', 'a', '/a', '//a/b', '/a/', '/a?x=1&y=2', '/a#f', 'http://o.example/x', 'https://o.example', 'HTTPS://o.example/x', 'ftp://o.example/x', '//o.example/x', "/it's", '/"q"', '/<x>', '/a b', '/日本語', '/caf%C3%A9'];
$sitemap('paths', 'https://example.com', array_map(fn ($p) => ['path' => $p], $paths));
$sitemap('paths with no site url', '', array_map(fn ($p) => ['path' => $p], $paths));
$sitemap('hostile paths', 'https://example.com', array_values(array_map(fn ($t) => ['path' => $t], $hostile)));

$rules = ['/admin', '/login/', '/a/b//', '', '/', 'private', '/café', '/%61', '/*.pdf$', '/x_y'];
$locs = [
    'https://example.com', 'https://example.com/', 'https://example.com/admin', 'https://example.com/admin/', 'https://example.com/admin/x',
    'https://example.com/administrator', 'https://example.com/admin?x', 'https://example.com/admin#x', 'https://example.com/Admin',
    'https://example.com//admin', 'https://example.com/x/../admin', 'https://example.com/login', 'https://example.com/login/x', 'https://example.com/a/b',
    'https://example.com/a/b/c', 'https://example.com/private', 'private/x', 'private', 'https://example.com/café/1', 'https://example.com/%61/x',
    'https://example.com/x.pdf', "https://example.com/x\ny", "https://example.com/admin\n", 'https://other.example/admin/x', '/admin/x', '//host.example/admin/x',
];
$sitemap('the disallow list', 'https://example.com', array_map(fn ($p) => ['path' => $p], array_values(array_filter($locs, fn ($l) => $l !== 'private'))), $rules);

// parse_url decides what the leak guard sees, so its answers are pinned on their own.
$urls = [...$locs, ...array_values($hostile),
    '', ':', ':80', ':80/x', 'a:80', 'a:80/x', 'a:b', 'a:b/c', 'a:/x', 'a://', 'a:///x', 'a://b', 'file:///x', 'file:///C:/x', 'file://h/x', 'FILE:///x',
    'mailto:x@example.com', 'http:', 'http:/', 'http://', 'http:///x', 'http://:80/x', 'http://h:80', 'http://h:80/x', 'http://h:/x', 'http://h:99999/x',
    'http://h:65535/x', 'http://h:65536/x', 'http://h:123456/x', 'http://h:8a/x', 'http://h:a/x', 'http://h:+1/x', 'http://h:-1/x', 'http://h: 1/x', 'http://u:p@h/x', 'http://u@h:8/x', 'http://@/x', 'http://u:p@/x', 'http://a@b@c/x',
    'http://[::1]/x', 'http://[::1]:80/x', 'http://[::1/x', 'http://h?q', 'http://h#f', 'http://h?q/x', 'http://h/x?q#f', 'http://h/x#f?q', 'http://h/#/x',
    '//h/x', '//h', '//', '///x', '//h:80/x', '//h:x/y', '//u:p@h/x', '/x:80', '/x:80/y', '/x:y', 'x/y:80', 'x/y:80/z', '?x', '#x', '?a:80', '#a:80/x', '//?a:80/x', 'x?a:1/', 'ä://h/x', 'a_b://h/x', 'a+b-c.d://h/x', "http://h/\x01\x7F\u{80}x", "http://h\n/x", 'http://h:12é/x', "a:\t80/x", 'http://é:80/x', '0://h/x', ':/x', '://h/x', '//:80/x', '/:80', '//a:80:90/x', 'x:123456/y', 'x:12345', 'x:1234567', 'x:65536', 'x:65536/y', 'x:99999/',
];
$parsed = array_map(fn (string $url): array => ['url' => $url, 'path' => parse_url($url, PHP_URL_PATH) ?: '/'], array_values(array_unique($urls)));

// -- route patterns ----------------------------------------------------------

$globs = [];
foreach (['*', '', 'a', 'admin.*', '*.edit', 'a*b*c', '**', 'a.b', 'a+b', '[a]', 'admin.*.show', '*a*', 'a*a', "a\n*", 'é*', 'a\\*', '#*'] as $pattern) {
    foreach (['', 'a', 'admin.', 'admin.users', 'Admin.users', 'xadmin.users', 'admin.users.show', 'posts.edit', 'abc', 'a1b2c', 'acb', 'abcb', 'axb', 'a.b', 'a+b', '[a]', "a\nb", "admin.x\ny", 'été', 'a\\x', 'a*', '#x', "a\n"] as $value) {
        $globs[] = [$pattern, $value, Str::is($pattern, $value)];
    }
}

// -- the markdown route -------------------------------------------------------

$markdown = [];
// `/.md` is not here: PHP answers it with a 500, because the empty `path` is
// never passed to the controller. This port reads it as the front page.
$http = $app->make(HttpKernel::class);
foreach (['/a.md', '/a/b.md', '/a.md/', '//a.md', '/a.md?x=1', '/a.md#f', '/a.MD', '/a', '/a.md.md', '/a.mdx', '/md', '/a%2Emd', '/a%20b.md', '/a+b.md', '/caf%C3%A9.md', '/%E6%97%A5%E6%9C%AC.md', '/a%2Fb.md', '/..%2F..%2Fetc%2Fpasswd.md', '/a%0Ab.md', '/a%00b.md', '/a%zz.md', '/a%.md', '/a%2.md', '/%252e.md', '/a//b.md', '/a%3Fb.md', '/a%23b.md', '/a.md%2F', '/%2Fa.md', '/a%5Cb.md', '/nope.md'] as $target) {
    $seen = null;
    $seo = $make([]);
    $seo->markdownUsing(function (string $path) use (&$seen): ?string {
        $seen = $path;

        return $path === '/nope' ? null : "# {$path}\n";
    });
    $response = $http->handle(Request::createFromBase(new Symfony\Component\HttpFoundation\Request(server: [
        'REQUEST_METHOD' => 'GET', 'REQUEST_URI' => $target, 'HTTP_HOST' => 'example.com', 'HTTPS' => 'on',
    ])));
    $ok = $response->getStatusCode() === 200;
    $markdown[] = ['target' => $target, 'path' => $seen, 'status' => $response->getStatusCode()] + ($ok ? ['type' => $response->headers->get('Content-Type'), 'body' => $response->getContent()] : []);
}

// -- validate ------------------------------------------------------------------

$good = ['title' => 'A good enough title', 'description' => str_repeat('d', 80)];
$pages = [
    ['route' => 'ok', 'uri' => '/ok', 'seo' => $good],
    ['route' => 'dup.1', 'uri' => '/dup/1', 'seo' => ['title' => 'The same title twice'] + $good],
    ['route' => 'dup.2', 'uri' => '/dup/2', 'seo' => ['title' => 'The same title twice'] + $good],
    ['route' => 'dup.hidden', 'uri' => '/dup/3', 'seo' => ['title' => 'The same title twice', 'noindex' => true] + $good],
    ['route' => 'no.title', 'uri' => '/no-title', 'seo' => ['title' => ''] + $good],
    ['route' => 'no.title.2', 'uri' => '/no-title-2', 'seo' => ['title' => ''] + $good],
    ['route' => 'short', 'uri' => '/short', 'seo' => ['title' => 'Short', 'description' => 'Short.']],
    ['route' => 'long', 'uri' => '/long', 'seo' => ['title' => str_repeat('t', 61), 'description' => str_repeat('d', 161)]],
    ['route' => 'edges.low', 'uri' => '/edges-low', 'seo' => ['title' => str_repeat('a', 10), 'description' => str_repeat('d', 50)]],
    ['route' => 'edges.high', 'uri' => '/edges-high', 'seo' => ['title' => str_repeat('b', 60), 'description' => str_repeat('d', 160)]],
    ['route' => 'edges.under', 'uri' => '/edges-under', 'seo' => ['title' => str_repeat('c', 9), 'description' => str_repeat('d', 49)]],
    ['route' => 'multibyte', 'uri' => '/multibyte', 'seo' => ['title' => str_repeat('日', 61), 'description' => str_repeat("\u{1F680}", 161)]],
    ['route' => 'emoji', 'uri' => '/emoji', 'seo' => ['title' => str_repeat("\u{1F680}", 60), 'description' => str_repeat("e\u{301}", 26)]],
    ['route' => 'no.description', 'uri' => '/no-description', 'seo' => ['title' => 'No description here']],
    ['route' => 'canonical.empty', 'uri' => '/canonical-empty', 'seo' => ['title' => 'Canonical is empty', 'canonical' => ''] + $good],
    ['route' => 'canonical.relative', 'uri' => '/canonical-relative', 'seo' => ['title' => 'Canonical is relative', 'canonical' => '/x'] + $good],
    ['route' => 'canonical.script', 'uri' => '/canonical-script', 'seo' => ['title' => 'Canonical is a script', 'canonical' => 'javascript:"<x>"&\''] + $good],
    ['route' => 'jsonld', 'uri' => '/jsonld', 'seo' => ['title' => 'Broken structured data', 'jsonLd' => [['@type' => 'X'], ['@context' => 'x', '@type' => 'Ok'], 'text', ['@context' => 'x'], ['@context' => 'x', '@type' => null]]] + $good],
    ['route' => 'root', 'uri' => '/', 'seo' => ['title' => 'The home page title'] + $good],
];
$throws = ['route' => 'throws', 'uri' => '/throws', 'throws' => 'No row <1> & "2"'];
$validate = [];
$routed = false;
foreach ([
    'everything' => [[...$pages, $throws], $site],
    'clean' => [[$pages[0]], $site],
    'warnings only' => [[$pages[0], $pages[8], $pages[10]], $site],
    'nothing to check' => [[], $site],
    'no site url' => [[$pages[0]], ['siteName' => 'Example']],
] as $name => [$list, $options]) {
    $routes = new RouteCollection;
    app('router')->setRoutes($routes);
    foreach ($list as $page) {
        Route::get($page['uri'], fn () => '')->name($page['route']);
    }
    $row = ['name' => $name, 'options' => $options, 'pages' => $list];
    foreach (['json', 'junit'] as $format) {
        foreach ([false, true] as $strict) {
            $seo = $make($options);
            foreach ($list as $page) {
                $seo->route($page['route'], isset($page['throws'])
                    ? fn () => throw new RuntimeException($page['throws'])
                    : $partial($page['seo']));
            }
            $exit = Artisan::call(ValidateCommand::class, ['--format' => $format, '--strict' => $strict]);
            $out = preg_replace('/\r?\n\z/', '', Artisan::output());
            $row[$format] = $format === 'json' ? json_decode($out, true, flags: JSON_THROW_ON_ERROR) : str_replace(PHP_EOL, "\n", $out);
            $row[$strict ? 'strictExit' : 'exit'] = $exit;
        }
    }
    $validate[] = $row;
}

// -- write ---------------------------------------------------------------------

$sections = compact('heads', 'jsonLd', 'values', 'sitemaps', 'parsed', 'globs', 'markdown', 'validate');
$sections['strings'] = array_values($hostile);
preg_match('/^## \[(\d+\.\d+\.\d+)\]/m', (string) file_get_contents($source.'/CHANGELOG.md'), $version);
$json = "{\n\"source\": ".json_encode(['package' => 'particle-academy/fancy-seo', 'version' => $version[1]], JSON_UNESCAPED_SLASHES);
foreach ($sections as $name => $rows) {
    // One row to a line, ASCII only, so a diff reads and no editor can re-encode it.
    $json .= ",\n\"{$name}\": [\n".implode(",\n", array_map(
        fn (mixed $row): string => json_encode($row, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR | JSON_PRESERVE_ZERO_FRACTION),
        $rows,
    ))."\n]";
}
$target = dirname(__DIR__).'/tests/fixtures/php-reference.json';
@mkdir(dirname($target), 0777, true);
file_put_contents($target, $json."\n}\n");
fwrite(STDOUT, $target.': '.filesize($target)." bytes\n");
foreach ($sections as $name => $rows) {
    fwrite(STDOUT, "  {$name}: ".count($rows)."\n");
}
