<?php
declare(strict_types=1);

// CI-only helper: connect to the disposable fixture database, not a webtrees installation.
$root = getenv('WT_TEST_ROOT');
$temp = getenv('RUNNER_TEMP');
if (!$root || !$temp || !str_starts_with($root, $temp . '/')) {
    throw new RuntimeException('Refusing to use a non-fixture installation');
}
$engine = getenv('WT_TEST_DB') ?: 'sqlite';
$pdo = match ($engine) {
    'sqlite' => new PDO('sqlite:' . $root . '/data/contributions_fixture.sqlite'),
    'mysql' => new PDO('mysql:host=127.0.0.1;port=3307;dbname=contributions_fixture;charset=utf8mb4', 'fixture', getenv('WT_TEST_DB_PASSWORD')),
    default => throw new RuntimeException('Unknown test database'),
};
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_NUM);
$params = json_decode($argv[2] ?? '[]', true, flags: JSON_THROW_ON_ERROR);
$statement = $pdo->prepare($argv[1]);
$statement->execute($params);
echo json_encode($statement->columnCount() ? $statement->fetchAll() : [], JSON_THROW_ON_ERROR);
