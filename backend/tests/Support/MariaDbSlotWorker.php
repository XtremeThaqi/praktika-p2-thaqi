<?php

declare(strict_types=1);

use Tests\Support\TestDatabaseSafety;

[$script, $slotId, $directory, $marker, $holdSeconds] = $argv + [null, null, null, null, '0'];
$database = getenv('DB_DATABASE') ?: '';
$host = getenv('DB_HOST') ?: '127.0.0.1';
$port = getenv('DB_PORT') ?: '3306';
$username = getenv('DB_USERNAME') ?: 'root';
$password = getenv('DB_PASSWORD') ?: '';

require_once __DIR__.'/TestDatabaseSafety.php';
$remoteHost = getenv(TestDatabaseSafety::REMOTE_HOST_VARIABLE) ?: null;

if ($database !== 'praktika_p2_test' || ! TestDatabaseSafety::allowsHost($host, $remoteHost)) {
    fwrite(STDERR, "Unsafe MariaDB worker configuration.\n");
    exit(2);
}

$options = [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION];
if (getenv('MYSQL_ATTR_SSL_CA')) {
    $options += [PDO::MYSQL_ATTR_SSL_CA => getenv('MYSQL_ATTR_SSL_CA'), PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT => true];
}

try {
    $pdo = new PDO("mysql:host={$host};port={$port};dbname={$database}", $username, $password, $options);
    $pdo->beginTransaction();
    $query = $pdo->prepare('SELECT reserved_count, capacity FROM pickup_slots WHERE id = ? FOR UPDATE');
    $query->execute([(int) $slotId]);
    $slot = $query->fetch(PDO::FETCH_ASSOC);
    if (! $slot) {
        throw new RuntimeException('Pickup slot was not found.');
    }
    if ((int) $holdSeconds > 0) {
        file_put_contents($directory.DIRECTORY_SEPARATOR.$marker, 'locked');
        sleep((int) $holdSeconds);
    }
    if ((int) $slot['reserved_count'] >= (int) $slot['capacity']) {
        $pdo->rollBack();
        file_put_contents($directory.DIRECTORY_SEPARATOR.$marker.'-result', 'full');
        exit(0);
    }
    $update = $pdo->prepare('UPDATE pickup_slots SET reserved_count = ? WHERE id = ?');
    $update->execute([(int) $slot['reserved_count'] + 1, (int) $slotId]);
    $pdo->commit();
    file_put_contents($directory.DIRECTORY_SEPARATOR.$marker.'-result', 'reserved');
    exit(0);
} catch (Throwable $exception) {
    if (isset($pdo) && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    file_put_contents($directory.DIRECTORY_SEPARATOR.$marker.'-result', get_class($exception));
    exit(1);
}
