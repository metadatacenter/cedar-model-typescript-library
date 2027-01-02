# CEDAR Model TypeScript Library

[![Test](https://github.com/metadatacenter/cedar-model-typescript-library/actions/workflows/test.yml/badge.svg?branch=develop)](https://github.com/metadatacenter/cedar-model-typescript-library/actions/workflows/test.yml)

The CEDAR Model TypeScript Library is a TypeScript implementation of the
[CEDAR](https://metadatacenter.org/) artifact model. It provides typed models,
builders, readers, writers, and validators for CEDAR templates, elements, fields,
and metadata instances.

The library reads and writes the JSON, JSON-LD, and YAML representations used by
CEDAR. Applications can use the same model to construct artifacts, parse existing
artifacts, validate metadata instances, and translate between serializations.

For an introduction to the API and examples covering fields, elements, templates,
instances, readers, and writers, see the
[CEDAR Model TypeScript Library documentation](https://metadatacenter.readthedocs.io/en/latest/developer-guide/cedar-model-typescript-library/).

This README covers installing, building, and testing the library.

## Installing the Library

Releases are published to npmjs.org as
[`cedar-model-typescript-library`](https://www.npmjs.com/package/cedar-model-typescript-library):

```shell
npm install cedar-model-typescript-library
```

The package includes CommonJS and ES module bundles together with TypeScript
declarations. Import its public API from the package entry point:

```typescript
import { CedarReaders, CedarWriters, JsonTemplateReaderResult, Template } from 'cedar-model-typescript-library';

export function jsonTemplateToYaml(templateJson: string): string {
  const result: JsonTemplateReaderResult = CedarReaders.json().getStrict().getTemplateReader().readFromString(templateJson);

  const errorCount = result.parsingResult.getBlueprintComparisonErrorCount();
  if (errorCount > 0) {
    throw new Error(`Template contains ${errorCount} parsing errors`);
  }

  const template: Template = result.template;

  return CedarWriters.yaml().getStrict().getTemplateWriter().getAsYamlString(template);
}
```

Reader results also contain a parsing report. Applications that accept external
artifacts should inspect its errors and warnings before using the parsed artifact.

## Immutable models and editing drafts

Constructors, model factories, builders and readers return immutable model graphs. Nested
constraints, child deployments, annotations, arrays and collection contents are protected at
runtime, including for JavaScript callers. Publishing a model detaches mutable inputs; it does
not freeze the caller's data. Already immutable children can be shared by cached parents.

Use `artifact.withChanges({ schema_name: 'New name' })` or
`ModelCopies.withChanges(value, changes)` for a changed copy. A container's
`withChild(child, deployment)` adds or replaces the named child without changing its order or
any earlier model. Builders remain reusable and mutable; each `build()` publishes a snapshot.
Serialized JSON remains a fresh, editable document.

Editors can keep an explicitly owned mutable draft, then publish an immutable snapshot:

```typescript
import { ModelDrafts, InstanceDataStringAtom } from 'cedar-model-typescript-library';

const draft = ModelDrafts.copyOf(instance);
draft.dataContainer.setValue('Answer', new InstanceDataStringAtom('Updated'));
ModelDrafts.assign(draft, { schema_name: 'Edited metadata' });
const saved = ModelDrafts.finish(draft);
```

For scratch construction, `ModelDrafts.create(() => new InstanceDataContainer())` creates
working data directly. Its callback must be synchronous. Drafts must belong to one builder or
editing session; do not publish or cache them as completed artifacts. Legacy setters and
collection-editing methods operate on drafts and reject changes to completed graphs.
TypeScript `readonly` annotations help catch mistakes; runtime ownership protection also
applies when a caller casts away those annotations.

`InstanceInflater.inflate` and `inflated` both return a new completed instance. Always use
the returned value; neither changes the input. Snapshot and draft copies preserve reader
validation evidence and stored ordering, so making a copy does not change validation verdicts.

## Paragraph length constraints

Use the paragraph builder to set the same minimum and maximum lengths supported
by Java's `TextAreaField`:

```typescript
import { CedarBuilders, TextArea } from 'cedar-model-typescript-library';

const paragraph: TextArea = CedarBuilders.textAreaBuilder().withSchemaName('Summary').withMinLength(20).withMaxLength(500).build();
```

Both limits are optional; pass `null` to clear one. Zero is retained as an explicit
limit. JSON, full YAML and compact YAML preserve the limits, including on nested
and repeated fields. These describe character lengths, independently of the
number of field occurrences. Paragraph builders do not expose a regex constraint.

## Canonical schema output

Standalone attribute-value fields use Java's array envelope (`type: array`, `minItems: 0`,
`items: <field definition>`), just like deployed groups. The JSON reader also accepts the
historical unwrapped definition.

Generated templates permit optional instance `_annotations` and its optional `@nest` context
mapping. Annotation entries follow the existing CEDAR meta-schema: an IRI object or a literal
value object, with no extra properties. These declarations are platform metadata, not child fields.
Older templates without the declarations remain readable; writing them adds the declarations.

Annotation predicates must be absolute IRIs. A bare prefix and local name such as
`rdfs:comment` is ambiguous without a prefix declaration. Use its full IRI instead.
A nonempty annotation map requires `"_annotations": "@nest"` in the same object's JSON-LD
context. Writers regenerate the term from the annotations. Readers accept older documents
without it so an editor can correct them.

In YAML, templates and template instances use `annotations`. An element occurrence uses
`_annotations` because `annotations` is already a legal attribute group in that position.
Both represent a map from predicate IRIs to a single `id` or `value`. A template must permit
the annotation and context entries before an annotated occurrence can be saved.

Existing JavaScript `number` inputs keep the decimal spelling Java gives the same double. Raw JSON/YAML
and numeric-string builder inputs preserve exact decimal values, including integers beyond 2^53.
`NumericValue` is a `number` or immutable `ExactDecimal`; use `NumericPolicy.compare` for comparisons,
`String(value)` for display, and `JsonSourcePolicy.stringify` for portable exact JSON serialization.
Bounds stay JSON numbers and CEDAR numeric defaults stay strings. Supplying an already-rounded
JavaScript number cannot recover the original digits; use a raw source or a string builder argument.

Raw readers reject duplicate decoded keys, trailing JSON, multiple YAML documents, nonfinite numbers,
custom YAML tags and recursive aliases. YAML uses core scalar resolution: `yes` is a string, `012`
is decimal twelve, and timestamps stay strings until their model property reads them. Keys retain
their exact spelling. Ordinary text values retain their lexical spelling, so `value: 007` reads as `"007"`.
For `xsd:boolean` and its expanded IRI, strict JSON and YAML readers require a datatype and a native
`true`, `false` or `null` as the only two properties. Quoted Boolean strings and numbers are invalid.
The February 2024 JSON compatibility reader preserves malformed text for inspection. The YAML instance
reader refuses what the Java reader refuses in an instance's data. A null, an empty mapping or an
empty list is refused there, except a typed Boolean blank or a null value beside a label, a preferred label or a notation,
which reads as no value. A field value must be a string, a number or a boolean, and a child or an
attribute must be a mapping. Malformed sources raise an error; readers never replace them with
empty artifacts.

The strict JSON and YAML readers refuse a text or numeric field whose rules contradict each other or
whose default breaks them, as the Java reader does. Examples are a minimum length above the maximum, a
default longer than the maximum length, and a default with more decimal places than the field allows.
The February 2024 JSON compatibility reader reads such a field, so an editor can show the rule and have
it repaired. A pattern is one of those rules. A strict reader refuses a field whose pattern is invalid,
whose default does not match it, or whose pattern takes too much work to check. The field builders and
the value constraint builder refuse the same patterns.

The YAML readers refuse a key they do not read, as the Java readers do, and the error names the key
and its path. A misspelled key, or a key the form has only for another field type, such as a `unit`
on a text field, is refused rather than dropped. The keys a document names itself stay open: an
instance's children, annotation names, and the attributes of an attribute-value field. An attribute
may not take a key that an answer or an element occurrence can have, such as `value` or `type`, since
those keys tell a reader what a mapping under `children` is.

A YAML instance leaves out the `@context` property IRIs of its children, because the template states
them, and the inflater takes them from the template. An attribute of an attribute-value field is the
exception, since its name and its property IRI belong to the instance. Each attribute states its IRI
beside its value under `propertyIri`, the key a template uses for a child's property IRI, in the full
and the compact form. The reader puts it back among the IRIs of the container that holds the
attribute. An attribute may omit it, as a draft does before the server assigns one, and an ordinary
field value that states one is refused. The Java library writes and reads the same form.

`YamlKeyVocabularyConcordance` holds the readers to the keys the Java reader reads in every corpus
document.
`JsonSourcePolicy` is also available from `/policy`; `YamlSourcePolicy` is in the full package.
Browser bundlers resolve `/policy` to its ES module bundle; CommonJS consumers retain the
CommonJS entry point.

`TimestampPolicy` and `IsoDate` preserve the source calendar, explicit UTC offset and up to nine
fractional-second digits. Missing offsets and impossible dates are rejected. Minute-only times,
case-insensitive T/Z and legacy colonless offsets remain accepted and render canonically. Temporal
field answers follow their own declared type and precision; they are not provenance timestamps.

## Importing full YAML with published value constraints

For a template, element or field with `modelVersion`, resolve external references before loading
the schema into Designer. The host provides its authenticated fetch function and trusted CEDAR
resource server URL. Treat the identifier as a path parameter and never fetch the IRI directly.

```ts
import { resolveYamlSchema } from 'cedar-model-typescript-library';

const schema = await resolveYamlSchema(yaml, async (id) => {
  const response = await authorizedFetch(`${resourceBase}/value-constraints/${encodeURIComponent(id)}`, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error('Cannot load the referenced value constraint.');
  return response.text();
});
designer.loadArtifact(schema);
```

The lookup receives the requested ID and version once per distinct reference per import.
The resolver checks the returned ID, version and publication status. If a lookup fails or the
binding is invalid, the promise rejects before Designer loads anything. Inline fields need no lookup.

## Unicode field identifiers

JSON `@id` and YAML `id` field values accept RFC 3987 Unicode IRI characters without normalizing
the stored string. This includes U+00A0 in an ontology term. Ordinary ASCII spaces, controls,
malformed percent escapes, lone surrogates and noncharacters are rejected. Private-use characters
are permitted only in the query component. Raw Unicode and percent-encoded identifiers remain
distinct, as RDF identity requires. Artifact and element-occurrence identifiers retain their
existing URI rules.

## Building

Use Node 26.15.1, which `.nvmrc` and CI both specify:

```shell
nvm use
npm ci
npm run build
```

The build writes the publishable package to `dist/`. It contains the CommonJS and
ES module bundles, source maps, TypeScript declarations, package manifest,
license, and this README.

Bundlers use the modular `esm/` tree through the package's `module` and browser mappings.
The main, `/policy` and `/schema` entries share their policies and class identities, and an
unused model or YAML module can be discarded. YAML is vendored with its license, so these
entries need no extra dependency installation. Keep the `esm/` directory with the package.
The existing `index.esm.js`, `policy.esm.js` and `schema.esm.js` files remain self-contained
for hosts that copy one script; CommonJS and UMD entry points keep their existing paths.
`npm run test:package` checks the packed interfaces and bounds narrow browser imports so
the full model cannot accidentally return to a scalar-only consumer.

For local development, rebuild when source files change:

```shell
npm run build:watch
```

To make the built package available to a local consumer through npm linking:

```shell
npm run build
npm run link
```

Then run `npm link cedar-model-typescript-library` in the consuming project.

## Testing

Run the same checks exercised by continuous integration:

```shell
npm run lint
npm run typecheck
npm run test:coverage
npm run parity:yaml
npm run parity:json
npm run test:package
```

`npm run test:ci` runs all six checks above concurrently within
`CEDAR_TEST_WORKERS` (1–16; by default half the available CPUs, capped at 8).
Use `CEDAR_TEST_WORKERS=1 npm run test:ci` for serial diagnosis. Coverage gets
most of the budget; parity runs use private temporary output trees, and only
packaging writes `dist/`. Fixture generation completes before any checks start, since parity and Jest
read the same generated case module.
Every stage reports its elapsed time, and any failed check fails the gate.
Run concurrent gates in separate checkouts, not against the same output tree.

The unit suite covers the model and serialization behavior. The parity gates
compare the TypeScript library with the Java CEDAR Artifact Library over the
vendored JSON and YAML corpora: the four numbered collections and the CEE
suite's templates and instances. A CEE suite instance that names no template
is rendered as a host stores it, with the template in its own case and its case
identifier as its name. `itest/scripts/ceeSuiteParity.ts` lists each suite case
that only one library renders, with the reason; each one is an open defect.

The two libraries must also reach the same verdict on every instance.
`itest/InstanceVerdictConcordance.spec.ts` checks that `InstanceValidator`'s
save decision equals the verdict of the Java validation library, which the
server applies to every write, on each corpus instance that has its template
beside it. Further cases probe shapes the corpus holds no example of: a corpus
case whose instance, and sometimes template, is changed by a few JSON Patch
operations, for instance into an unfilled controlled term or a template that
requires fewer children. Each is judged against the stored template, as the
server judges it. The Java verdicts are recorded in
`itest/resources/concordance/instance-verdicts.json` by cedar-development's
`ops/artifacts/cedar_corpus_instance_verdicts.py`, with a lock naming the validator and
corpus commits; regenerate them after either changes. A case on which this
library still disagrees is listed as an open defect in the spec, and fixing it
makes the spec fail until the entry is removed.

`npm run test:package` builds the package that would be published, packs and
installs it into an isolated consumer, and exercises its CommonJS bundle, ES
module bundle, and TypeScript declarations.

## Releasing

Release preparation and publication are documented in the
[CEDAR npmjs Release Runbook](https://github.com/metadatacenter/cedar-development/blob/develop/ops/NPMJS-RELEASE-RUNBOOK.md),
which covers this library and the embeddable editor together. The release
command publishes `dist/`, not the repository root.

## YAML Vocabulary and Precision

Each choice uses `type: term`, `termIri` and `termLabel`. Add `vocabulary: {acronym: CL, system: bioportal}`
for a lookup. Omit `vocabulary` for a listed answer. Optional `source` text records
the list's origin and defaults to `CEDAR`. JSON keeps its explicit types.
A listed value with a vocabulary identity, system or release needs review before export.

`vocabulary.iri` identifies a vocabulary and `vocabulary.serviceUri` is an ontology
service address. `vocabulary.version` pins a release. Filled answers retain
`sourceVersion`. Artifact versions, bindings and references keep `version`.
Temporal and duration granularities use `fractional-second` in YAML and `decimalSecond` in JSON.

## Pattern matching

A field's pattern is an ECMAScript regular expression without flags, held to the whole value as
`^(?:pattern)$`. The library answers it with a matcher of its own, which the Java validator also runs. The
two take the same steps, so a pattern gets one answer in both libraries and on every machine, including the
answer that it takes too much work. A browser's own engine could not give that answer, because it reports no
measure of its work and each engine gives up at a different point.

`RegexPolicy` in the full package and `/policy` evaluates patterns asynchronously.
`await policy.evaluate(pattern, value)` returns `match`, `mismatch`, `invalid`, `limit` or `cancelled`. Passing
`null` checks the pattern alone and returns `valid` when it can be read. Empty optional answers are the
caller's concern. Never treat `limit` or `cancelled` as a match.

An evaluation is a `limit` after 1,000,000 steps, where reading a run of characters counts one step for
every 16 of them. That is about 30 milliseconds on a current computer. A pattern is also a `limit` when it
is longer than 10,000 UTF-16 code units or nests groups more than 250 deep. Checks run in the order they
were requested, and the page gets a turn between them once they have taken 10 milliseconds together. An
AbortSignal can cancel obsolete work. Call `dispose()` when the owner is destroyed. No worker is involved,
so a host's CSP needs no permission for one.

The matcher departs from recent browsers in two ways. A group's name uses ASCII letters, digits, `$` and `_`
alone and is used once in a pattern, and inline flags such as `(?i:a)` are invalid. The cases recorded from
the Java validator state the number of steps with each answer, and both libraries and Chromium, Firefox and
WebKit are tested against them.

Artifact YAML always uses the core scalar rules, including documents explicitly
marked YAML 1.1 or 1.2. Custom tags are rejected on mapping keys as well as values.

`RegexChecks` owns the current regex work for one document or control. Call
`checks.run(() => validate())` for a synchronous report; validators inside that
scope use `RegexChecks.inspect(pattern, value)` and may receive `pending`.
The owner callback runs when the current batch settles. Re-running retains only
current checks and cancels obsolete work; retained results are bounded to 1,024 entries and
4,000,000 UTF-16 code units, and a check past either bound is answered at once.
`await RegexChecks.validate(() => validate())` is the asynchronous boundary for a headless consumer.
Pending results must block
valid/saveable status without being presented as a malformed answer. Dispose the
checks when their document or control is removed.

## Value validation and save policy

`InstanceValidator.validateReport(instance, template)` returns categorized findings with RFC6901
paths, `structurallyValid`, `canSave`, and `isValid`. The existing `validate` method retains its
`JsonArtifactParsingResult` API, with structural errors and quality warnings. A well-formed answer
outside a numeric bound or another declared constraint has `canSave: true` and `isValid: false`.
Missing structural properties and malformed typed values block saving.

The server judges an instance against the template document as it is stored. An older template can
require fewer children than the model would write, admit further keys through `additionalProperties`,
or require only `@value` of a date or number, and neither this library's model nor the Java one keeps
those facts. A caller holding the stored JSON template passes it as a third argument,
`validateReport(instance, template, storedTemplate)`, and the validator reads them from it. It
also judges each container's property IRIs against the stored `@context` schema: a declared child
must map to the IRI the template gives it, an undeclared term must be admitted, and a required one
must be there. Without the stored template, the instance is judged against the template as the
model writes it, and its `@context` is not judged.

The instance is judged as it was stored: a value with an optional property held as null keeps it,
and a container keeps the standard prefixes and term definitions its `@context` held, though the
writer leaves out the first and writes its own of the second. A caller that saves through
`InstanceInflater` and this library's JSON writer asks instead about what that write produces, and
passes `{ asWritten: true }` as a fourth argument. Each child then maps to the template's property
IRI, the root carries the standard terms, and a null optional property is left out, as the write
does. A term the template does not declare is still judged, since the write keeps it.

An editor's save leaves the instance's identity, its provenance and each element occurrence's `@id`
to the host and the server, which write them before judging the instance, so neither of those two
ways asks them of it. A caller asking whether the server would store a document exactly as it
stands, as a verbatim write stores it, passes `{ verbatim: true }`. Each container's own keys are
then held to the stored template too: its `@context` and `@id` and, at the root, the template,
name and provenance must be there where the template requires them and take values it admits. A
provenance timestamp must match the `date-time` format as the server's validator checks it,
`TimestampPolicy.matchesFormat`, and be readable by the model, `TimestampPolicy.canonical`. The
format admits some values the model refuses, such as the 30th of February, and the model reads
some the format refuses, such as a time without seconds.

An instance's `@type`, at the root and on each element occurrence, and its `_annotations` are its
own, so every save writes them as the instance holds them. The model keeps `@type`, one class as a
string and several as a list, as the Java model does, and every mode holds both keys to the stored
template: as stored, or with `asWritten` as the writer writes them. A `uri` format there is the
server's, `IdentifierPolicy.matchesUriFormat`, which admits a relative reference. The model asks
more, as Java's does: each class and each annotation's IRI is an absolute IRI, and a literal
annotation is a string, whatever the template's schema admits.

`TemplateValueValidator.validate(templateOrElementOrField)` checks definition/default consistency
without changing the model. `validateSource(rawDefinition)` supports retained imported definitions
after structural parsing; it does not replace the structural reader. Inconsistent defaults block
template saves. `FieldValuePolicy` supplies the shared local field rules; `ValidationPolicy` supplies
the different template/instance save decisions and is also available from the lightweight `/policy`
entry. Prefer these facts over a host-maintained list of warning codes.

The offline library reports applicable terminology/authority checks as `notChecked`. Hosts resolve
them through the existing services using exact identifiers and complete versioned constraints.
`passed`, `failed`, `notChecked` and `unavailable` are separate outcomes. Uncertainty does not prove
success or invalid membership; the common policy reports it without rejecting an instance.

Java owns the normative value/default, configuration and semantic-verification concordance corpora. Use
`npm run sync:concordance` against committed Java sources, then `npm run test:concordance`. For an
explicitly uncommitted review, `node scripts/sync-concordance.mjs --matrix <name> --working-tree`
records the base commit plus a hash of the actual Java source/test tree. Refresh it after further
Java edits; do not describe that lock as evidence of a committed revision.

### Validate the serialized schema

`SchemaArtifactValidator.structure(json, kind?)` checks a template, element or field before a reader
can normalize it. `validate(json, kind?)` also checks the raw constraints and defaults. Both return the
shared `ValidationSummary`; unknown terminology verification stays advisory for saving. The optional
kind is `template`, `element` or `field`. The lightweight browser entry is
`cedar-model-typescript-library/schema` (`schema.esm.js` for direct module loading).

The structural validators are compiled ahead of time from Java's Draft-04 meta-schemas. To adopt a
canonical change, run `npm run schemas:compile -- --sync /path/to/cedar-model-validation-library`.
The vendored resources, content hashes and generated validators travel together; `npm run schemas:check`
and every package build reject drift. Runtime validation does not compile schemas or evaluate source.
Occurrence counts are limited to Java's nonnegative 32-bit integer range in both the raw checker and
model deployment builders.

The package also carries `conformance/java-oracle.mjs` for consumer test gates. With Java 21 and Maven,
`createJavaOracle(SchemaArtifactValidator.schemaDigests, JsonSourcePolicy.stringify.bind(JsonSourcePolicy))`
starts the real Java validator and mandatory artifact reader, rejects a schema-hash mismatch, and
returns `validate(artifact, kind)` and `close()`. This is test tooling, never a browser dependency.
The Java dependency versions live in `tools/conformance/pom.xml`. Maven checks Nexus for a newer
CEDAR snapshot on every run, so a cached jar cannot stand in for the Java libraries on `develop`; a
local install newer than the latest published build still takes precedence. CED tests its actual coordinator and
serialized outputs with this oracle; the Designer host tests its final outgoing bodies with it.
The deployed server remains authoritative, including its checks after write-time normalization.

## License

The CEDAR Model TypeScript Library is released under the
[BSD 2-Clause License](https://github.com/metadatacenter/cedar-model-typescript-library/blob/main/license.txt).
