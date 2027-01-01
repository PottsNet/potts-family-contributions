<?php
declare(strict_types=1);
require getenv('RUNNER_TEMP') . '/webtrees-release/webtrees/vendor/autoload.php';
$module = require dirname(__DIR__) . '/module.php';
use Fisharebest\Webtrees\Individual;
use Fisharebest\Webtrees\Family;
use Illuminate\Support\Collection;
function same(mixed $actual, mixed $expected, string $message): void { if ($actual !== $expected) { throw new RuntimeException($message . ': ' . json_encode($actual)); } }
final class FactTestIndividual extends Individual {
    public array $testFacts = [];
    public array $testFamilies = [];
    public function __construct() {}
    public function xref(): string { return 'I1'; }
    public function facts(array $filter = [], bool $sort = false, int|null $access_level = null, bool $ignore_deleted = false): Collection { return new Collection($this->testFacts); }
    public function spouseFamilies(int|null $access_level = null): Collection { return new Collection($this->testFamilies); }
}
final class FactTestFamily extends Family {
    public array $testFacts = [];
    public function __construct() {}
    public function xref(): string { return 'F1'; }
    public function facts(array $filter = [], bool $sort = false, int|null $access_level = null, bool $ignore_deleted = false): Collection { return new Collection($this->testFacts); }
}
final class TestFact {
    public function __construct(private object $owner, private string $testTag) {}
    public function id(): string { return 'same-id'; }
    public function record(): object { return $this->owner; }
    public function tag(): string { return $this->testTag; }
    public function label(): string { return '<b>Event</b>'; }
    public function value(): string { return ''; }
    public function gedcom(): string { return "1 EVEN\n2 DATE 1900\n2 PLAC Example"; }
}
$i = new FactTestIndividual(); $f = new FactTestFamily();
$i->testFacts = [new TestFact($i, 'INDI:EVEN')];
$f->testFacts = [new TestFact($f, 'FAM:EVEN')];
$i->testFamilies = [$f];
$context = new ReflectionMethod($module, 'factContext');
same($context->invoke($module, $i, 'same-id'), null, 'Reject ambiguous older links with duplicate IDs');
same($context->invoke($module, $i, 'same-id', 'I1')['record_type'], 'INDI', 'Resolve individual fact by owning record');
same($context->invoke($module, $i, 'same-id', 'F1')['record_type'], 'FAM', 'Resolve family fact by owning record');
same($context->invoke($module, $i, 'same-id', 'F2'), null, 'Reject wrong owning record');
$view = file_get_contents(dirname(__DIR__) . '/resources/views/personal-facts-tab.phtml');
same(str_contains($view, "view('fact', ['fact' => \$fact, 'record' => \$individual])"), true, 'Retain normal webtrees renderer');
same(is_file(dirname(__DIR__) . '/resources/views/fact.phtml'), false, 'Obsolete override removed');
echo "Contribution fact context regression tests passed\n";

// Notices and acknowledgements may not accept record details or unverified names.
$notice = new ReflectionMethod($module, 'managerNotification');
$ack = new ReflectionMethod($module, 'contributorAcknowledgement');
$send = new ReflectionMethod($module, 'sendSubmissionNotifications');
same($notice->getNumberOfParameters(), 2, 'Notice accepts only the reference and review URL');
same($ack->getNumberOfParameters(), 1, 'Acknowledgement accepts only the reference');
same($send->getNumberOfParameters(), 3, 'Email delivery accepts only tree, reference and destination');
[$text, $html] = $notice->invoke($module, 123, 'https://example.invalid/review?manage=1&other="<test>"');
same(str_contains($text, 'contribution #123'), true, 'Manager notice contains a reference');
same(str_contains($html, '&amp;other=&quot;&lt;test&gt;&quot;'), true, 'Review URL is HTML escaped');
[$text, $html] = $ack->invoke($module, 123);
same(str_contains($text, 'Contribution reference: #123'), true, 'Generic text acknowledgement contains reference');
same(str_contains($html, '#123'), true, 'Generic HTML acknowledgement contains reference');
same(str_contains($text . $html, 'information about'), false, 'Acknowledgement contains no record name');
echo "Privacy-safe notification regression checks passed\n";
