# Application data dictionary

**Phase 13 proposal** · [Overview](DATABASE_ARCHITECTURE.md) · [All relationships](erd/RELATIONSHIPS.md) · [Cross-row constraints](DATABASE_CONSTRAINTS.md) · [Query plans](INDEXING_STRATEGY.md)

**Phase 14.6 implementation.** [Migration 0003](../../backend/apps/pos/migrations/0003_offline_grants.py) extends POS. Existing shift, site, installation, command and balance relationships define scope. The three additions are physical PostgreSQL tables.

|Table|Identity and protected facts|
|---|---|
|`pos_offlinegrant`|One per shift and issue command. Unique nullable device UUID, authorization epoch, expiry, bounded count and paise limits, enrollment and last sync times, revocation, ordered manifest, release and version. The drawer cannot close while unreleased.|
|`pos_allowance`|Unique grant and balance. Immutable catalog snapshot and positive allocated quantity, increasing consumed quantity up to the allocation and monotonic version. Both quantities use six decimal places. A balance cannot fall below outstanding reservations.|
|`pos_submission`|Primary key references the durable command. Original JSON evidence without the proof, fingerprint, grant, sequence and acceptance flag are immutable. Only one accepted row per grant and sequence. The linked command retains the outcome.|

**Phase 14.5 implementation.** See the [table list](../../backend/README.md#schema-and-limits). `access_terminalaccess` pairs an operator and terminal. A shift fixes operator, terminal, branch, site and INR. Opening, closing and optional review commands identify the actors. Conditional uniqueness excludes simultaneous open or pending drawers per operator or terminal. Carts store server-validated line inputs and a version. Drawer adjustments retain a request and an independent decision.

The cart UUID becomes the sale UUID. The sale references its command, shift and internal billing document. The document links the customer party, installation and immutable snapshot. Its lines hold base quantities, entered quantities, rates and tax classification. Sale allocations tie each line to one or more issue movements. A return item references the original line and condition. A return allocation links exactly one original allocation to the corresponding incoming movement. The sale remains unchanged.

Each payment belongs to one sale and allocates its whole amount to that document. One cash refund can reference the original cash tender and one approved return. Signed drawer movements reference a shift, unique command and optional payment or refund. Payment and drawer amounts are whole paise. `products_sku.non_taxable` defaults to false for both existing and new SKUs.

**Phase 14.4B implementation.** See the [physical table inventory](../../backend/README.md#schema-and-limits) and [movement guarantees](INVENTORY_LEDGER_DESIGN.md#phase-144-connected-operations). Quantities use `numeric(20,6)`. Balance identity comprises site, SKU, optional lot and serial, and condition. Movements hold signed change, resulting quantity and version, command, ordinal, reason and tracking links. Count and transfer documents share their submission command across lines, unique by position and by stock identity. Historic rows use position one. Nullable approval on an older dispatched transfer means the original requested amount. Discrepancy evidence references a transfer line and its reporting command.

Purchase order lines retain the unit price in whole paise and historical tax metadata. Each receipt split links one stock movement to its order line. A purchase return links one receipt and the requesting and deciding commands. Each return line links one original split and physical source, with a unique deduction movement on approval. An invoice match retains a supplier draft ID, revision, reference, receipt and immutable per-SKU comparison. Amounts remain reference facts.

**Phase 14.3 implementation.** See [physical tables](../../backend/README.md#schema-and-limits) and [draft restrictions](FINANCIAL_TRANSACTION_DESIGN.md#phase-143-draft-boundaries). The existing fiscal year owns periods and number series. The chart belongs to the single installation. A journal has a branch, period, actor, version, transaction date and optional source and reversal links. Lines use a single side and `numeric(16,0)` amount in paise. Documents share one header, ordered lines, optional original and an immutable snapshot relation. The party role distinguishes customer and supplier identities. Quantity is `numeric(20,6)` and rate is `numeric(24,8)` with whole-paise input. Unapproved totals and missing historical evidence remain null. Catalog classifications remain in products. Settings are versioned by type, separate from the locked counter. Draft audit events reference the existing command and affected UUID. Posting links, tax facts, discount allocation and issue events in the proposed dictionary remain future work.

**Implementation through Phase 14.2.** See the [migrated table list](../../backend/README.md#schema-and-limits) and [decision register](../architecture/ARCHITECTURE_DECISIONS.md#phase-142-implementation-decisions). The entries below remain the Phase 13 proposal. One product family holds shared details and an optional validated inline image up to 500 KB. Its default SKU and named variants carry status, threshold and tracking settings. SKU prices use `numeric(24,8)` paise and quantities use `numeric(20,6)`. Conversion ratios map an alternate unit directly to the SKU base. The customer app owns shared parties and addresses. Customer and supplier records retain separate codes and statuses. A single command row holds identity, fingerprint and final outcome. Its optional audit relationship preserves earlier events. Stock, balances and posting tables remain proposed.

Every entry is an application table, including explicit association tables. Names here are proposed physical table and column names. Use explicit table names and field mappings in future migrations. For a relationship, the Django field drops the final `_id`. All target columns are UUID primary keys. `PROTECT` in Django and `NO ACTION` in PostgreSQL apply to every FK. No automatic cascade or implied deletion when a field is nullable. A parent can have zero or more children unless the FK alone is unique, in which case zero or one. Required business minima are checked at commit.

**Reading the rows.** Default *none* requires a supplied value. NULL means absent. UUIDv4 means an application-generated random UUID. Input UUID means a validated stable client or command identifier with server generation allowed before the first attempt. Cart UUID also identifies the corresponding sale. `now` means the database transaction timestamp. Other constants are literal insert defaults. All dates are local business dates and instants are timezone-aware. Non-null text identifiers and required names must be nonblank. Distinguish unknown, empty and zero. `version` starts at one, stays positive and advances with `updated_at` on each accepted mutation. Use validated schema versions and limits for JSON. Time windows use an exclusive end. Types with numeric precision retain their stated digits and scale.

Amounts and debit, credit, tax, value, price and cost fields use INR paise. Decimal unit rates are paise per stated unit. Percent is in percentage points, quantities are in recorded units or base units as named. Effect and line ordinals start at one. The logical checks below include mandatory row checks in addition to these universal checks. Date checks abbreviated to “end after start” use the listed interval fields and allow an absent end. State transitions and aggregate checks belong to the linked constraint plan. Account authentication maps Django's encoded password to `password_hash`, never a clear password.

Each PK and unique key has a unique B-tree. `NND` means NULLS NOT DISTINCT, used for nullable scope keys. Other unique keys allow repeated nulls. “FK indexes” means one B-tree for each referencing column unless covered by the first column of an unconditional PK, unique or other B-tree. Other listed indexes are individual comma-separated key groups, all B-tree unless specified. No extra uniqueness or index is implied by a display label. Audit class S permits controlled cleanup, including revocation and expiry. E and C prohibit ordinary deletion. Only a separately authorized retention process can erase protected payloads, and durable posting identities must survive.

|Django app|Count|Tables|
|---|---:|---|
|accounts|7|[app_user](#app_user), [role](#role), [permission](#permission), [role_permission](#role_permission), [user_role](#user_role), [login_session](#login_session), [login_event](#login_event)|
|business|11|[installation](#installation), [business_settings](#business_settings), [registration](#registration), [fiscal_year](#fiscal_year), [branch](#branch), [site](#site), [warehouse](#warehouse), [terminal](#terminal), [terminal_site](#terminal_site), [document_policy](#document_policy), [number_series](#number_series)|
|access|2|[branch_access](#branch_access), [warehouse_access](#warehouse_access)|
|synchronization|9|[terminal_grant](#terminal_grant), [command](#command), [sync_submission](#sync_submission), [command_result](#command_result), [sync_conflict](#sync_conflict), [recovery_event](#recovery_event), [feed_clock](#feed_clock), [feed_change](#feed_change), [sync_cursor](#sync_cursor)|
|audit|1|[audit_event](#audit_event)|
|operations|4|[system_setting](#system_setting), [job](#job), [notification_preference](#notification_preference), [notification](#notification)|
|taxation|3|[tax_policy](#tax_policy), [tax_class](#tax_class), [tax_rate](#tax_rate)|
|catalog|11|[category](#category), [brand](#brand), [unit](#unit), [product](#product), [sku](#sku), [unit_conversion](#unit_conversion), [barcode](#barcode), [price_list](#price_list), [price](#price), [lot](#lot), [serial](#serial)|
|parties|4|[party](#party), [party_address](#party_address), [customer](#customer), [supplier](#supplier)|
|purchasing|5|[purchase_order](#purchase_order), [order_line](#order_line), [approval](#approval), [goods_receipt](#goods_receipt), [receipt_line](#receipt_line)|
|pos|2|[pos_shift](#pos_shift), [cart](#cart)|
|billing|6|[document](#document), [document_line](#document_line), [snapshot](#snapshot), [document_event](#document_event), [discount](#discount), [tax_fact](#tax_fact)|
|sales|3|[sale](#sale), [goods_return](#goods_return), [return_item](#return_item)|
|matching|2|[supplier_invoice](#supplier_invoice), [receipt_match](#receipt_match)|
|inventory|9|[stock_balance](#stock_balance), [transfer](#transfer), [transfer_item](#transfer_item), [stock_count](#stock_count), [count_item](#count_item), [adjustment](#adjustment), [adjustment_item](#adjustment_item), [stock_move](#stock_move), [valuation](#valuation)|
|accounting|5|[account](#account), [period](#period), [journal](#journal), [journal_line](#journal_line), [cash_account](#cash_account)|
|payments|7|[payment_method](#payment_method), [payment](#payment), [allocation](#allocation), [document_offset](#document_offset), [refund](#refund), [payment_verification](#payment_verification), [cash_movement](#cash_movement)|
|people|5|[department](#department), [designation](#designation), [employee](#employee), [employment](#employment), [work_shift](#work_shift)|
|devices|3|[device](#device), [device_config](#device_config), [employee_device](#employee_device)|
|attendance|2|[punch](#punch), [workday](#workday)|

## app_user

**accounts** · Custom login identity independent of employment.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`email`|text|TextField|no|none|—|
|`password_hash`|text|TextField|no|none|—|
|`is_active`|boolean|BooleanField|no|true|—|
|`auth_epoch`|bigint|BigIntegerField|no|1|—|
|`last_login`|timestamptz|DateTimeField|yes|NULL|—|
|`display_name`|text|TextField|no|none|—|

- **Unique beyond PK** · `email`
- **Row checks** · auth_epoch > 0.
- **Secondary indexes** · none
- **Validation** · Canonical lower-case email, Django encoded password only. No public signup. Bump epoch on credential or privilege changes.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## role

**accounts** · Named grant bundle.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`name`|text|TextField|no|none|—|
|`fixed`|boolean|BooleanField|no|false|—|
|`enabled`|boolean|BooleanField|no|true|—|

- **Unique beyond PK** · `name`
- **Row checks** · common rules only.
- **Secondary indexes** · none
- **Validation** · Seed eight roles. Protect the last administrator and fixed self-service boundary.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## permission

**accounts** · Action catalogue.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`code`|text|TextField|no|none|—|
|`description`|text|TextField|no|none|—|

- **Unique beyond PK** · `code`
- **Row checks** · common rules only.
- **Secondary indexes** · none
- **Validation** · Immutable action codes. Split read, post, override, refund, export and recovery.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## role_permission

**accounts** · Role to action membership.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`role_id`|uuid|ForeignKey|no|none|FK → [role](#role).id · PROTECT|
|`permission_id`|uuid|ForeignKey|no|none|FK → [permission](#permission).id · PROTECT|
|`enabled`|boolean|BooleanField|no|true|—|

- **Unique beyond PK** · `role_id, permission_id`
- **Row checks** · common rules only.
- **Secondary indexes** · FK indexes · `permission_id, role_id`
- **Validation** · Only delegated administrators may change grants. Invalidate affected sessions.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## user_role

**accounts** · User to role membership.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`user_id`|uuid|ForeignKey|no|none|FK → [app_user](#app_user).id · PROTECT|
|`role_id`|uuid|ForeignKey|no|none|FK → [role](#role).id · PROTECT|
|`enabled`|boolean|BooleanField|no|true|—|

- **Unique beyond PK** · `user_id, role_id`
- **Row checks** · common rules only.
- **Secondary indexes** · FK indexes · `role_id, user_id`
- **Validation** · Require active role and user. Reject incompatible self-service and admin combinations.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## login_session

**accounts** · Server session and revocation state.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`user_id`|uuid|ForeignKey|no|none|FK → [app_user](#app_user).id · PROTECT|
|`key_digest`|text|TextField|no|none|—|
|`epoch`|bigint|BigIntegerField|no|none|—|
|`issued_at`|timestamptz|DateTimeField|no|none|—|
|`expires_at`|timestamptz|DateTimeField|no|none|—|
|`last_seen`|timestamptz|DateTimeField|no|none|—|
|`revoked_at`|timestamptz|DateTimeField|yes|NULL|—|

- **Unique beyond PK** · `key_digest`
- **Row checks** · expires_at > issued_at.
- **Secondary indexes** · FK indexes · `user_id, expires_at` · `expires_at`
- **Validation** · Opaque cookie, store only lookup digest. Check idle and hard expiry plus epoch. Purge after retention.
- **Audit S** · Lifecycle state. Audit creation, access changes and expiration. Purge only under retention rules after references and retry holds clear.

## login_event

**accounts** · Login, logout and recovery attempt.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`user_id`|uuid|ForeignKey|yes|NULL|FK → [app_user](#app_user).id · PROTECT|
|`request_id`|uuid|UUIDField|no|none|—|
|`outcome`|text|TextField|no|none|—|
|`origin_tag`|text|TextField|yes|NULL|—|

- **Unique beyond PK** · none
- **Row checks** · outcome in success, denied, reset, logout.
- **Secondary indexes** · FK indexes · `user_id, created_at`
- **Validation** · Allow unknown principals. Minimize source metadata. Never retain submitted secrets.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## installation

**business** · Sole business and setup gate.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`singleton`|boolean|BooleanField|no|true|—|
|`state`|text|TextField|no|none|—|
|`legal_name`|text|TextField|no|none|—|
|`display_name`|text|TextField|no|none|—|
|`address`|text|TextField|no|none|—|
|`contact`|jsonb|JSONField|no|none|—|
|`state_code`|text|TextField|no|none|—|
|`business_type`|text|TextField|no|none|—|
|`logo_key`|text|TextField|yes|NULL|—|
|`currency`|text|TextField|no|INR|—|
|`timezone`|text|TextField|no|Asia/Kolkata|—|
|`completed_at`|timestamptz|DateTimeField|yes|NULL|—|

- **Unique beyond PK** · `singleton`
- **Row checks** · singleton true, currency INR, state initializing or ready, ready iff completed_at present.
- **Secondary indexes** · none
- **Validation** · Create under installation lock. ID is stable installation identity and survives restores.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## business_settings

**business** · Installation preferences.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`installation_id`|uuid|OneToOneField|no|none|FK → [installation](#installation).id · PROTECT|
|`payment_preferences`|jsonb|JSONField|no|none|—|
|`receipt`|jsonb|JSONField|no|none|—|
|`invoice`|jsonb|JSONField|no|none|—|
|`offline_policy`|jsonb|JSONField|no|none|—|
|`tax_mode`|text|TextField|no|none|—|
|`fiscal_start`|date|DateField|no|none|—|

- **Unique beyond PK** · `installation_id`
- **Row checks** · tax_mode inclusive or exclusive.
- **Secondary indexes** · FK indexes
- **Validation** · Validate settings versions, allowed tenders and paper formats. Never store secrets.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## registration

**business** · Business GST identity by effective period.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`installation_id`|uuid|ForeignKey|no|none|FK → [installation](#installation).id · PROTECT|
|`gstin`|text|TextField|no|none|—|
|`state_code`|text|TextField|no|none|—|
|`valid_from`|date|DateField|no|none|—|
|`valid_to`|date|DateField|yes|NULL|—|

- **Unique beyond PK** · `gstin, valid_from`
- **Row checks** · valid_to absent or > valid_from.
- **Secondary indexes** · FK indexes · `state_code, valid_from`
- **Validation** · Non-overlap by GSTIN. No fabricated GSTIN for unregistered trading.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## fiscal_year

**business** · Financial calendar.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`installation_id`|uuid|ForeignKey|no|none|FK → [installation](#installation).id · PROTECT|
|`starts`|date|DateField|no|none|—|
|`ends`|date|DateField|no|none|—|
|`status`|text|TextField|no|none|—|

- **Unique beyond PK** · `installation_id, starts`
- **Row checks** · ends > starts, status open or closed.
- **Secondary indexes** · FK indexes
- **Validation** · Non-overlapping half-open ranges per installation. Year closure requires period reconciliation.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## branch

**business** · Operating branch.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`installation_id`|uuid|ForeignKey|no|none|FK → [installation](#installation).id · PROTECT|
|`code`|text|TextField|no|none|—|
|`name`|text|TextField|no|none|—|
|`address`|text|TextField|no|none|—|
|`city`|text|TextField|no|none|—|
|`state_code`|text|TextField|no|none|—|
|`registration_id`|uuid|ForeignKey|yes|NULL|FK → [registration](#registration).id · PROTECT|
|`active`|boolean|BooleanField|no|true|—|

- **Unique beyond PK** · `code`
- **Row checks** · common rules only.
- **Secondary indexes** · FK indexes · `name`
- **Validation** · Require applicable registration at issue when configured. Do not infer from another site.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## site

**business** · Unique branch shop or warehouse stock location.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`branch_id`|uuid|ForeignKey|no|none|FK → [branch](#branch).id · PROTECT|
|`code`|text|TextField|no|none|—|
|`kind`|text|TextField|no|none|—|
|`active`|boolean|BooleanField|no|true|—|

- **Unique beyond PK** · `code` · `branch_id where kind=shop`
- **Row checks** · kind shop or warehouse.
- **Secondary indexes** · FK indexes · `branch_id, kind`
- **Validation** · One shop per branch, one warehouse detail per warehouse site. Freeze parent and kind after use.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## warehouse

**business** · Warehouse details extending site.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`site_id`|uuid|OneToOneField|no|none|FK → [site](#site).id · PROTECT|
|`name`|text|TextField|no|none|—|
|`city`|text|TextField|no|none|—|
|`address`|text|TextField|no|none|—|
|`state_code`|text|TextField|no|none|—|

- **Unique beyond PK** · `site_id`
- **Row checks** · common rules only.
- **Secondary indexes** · FK indexes · `name`
- **Validation** · Require warehouse-kind site. Validate branch through site and review registration scope.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## terminal

**business** · Paired register or work station.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`branch_id`|uuid|ForeignKey|no|none|FK → [branch](#branch).id · PROTECT|
|`code`|text|TextField|no|none|—|
|`name`|text|TextField|no|none|—|
|`state`|text|TextField|no|none|—|
|`generation`|bigint|BigIntegerField|no|1|—|

- **Unique beyond PK** · `code`
- **Row checks** · generation > 0, state pending, active or revoked.
- **Secondary indexes** · FK indexes · `branch_id, state`
- **Validation** · No browser-generated ID grants trust. Increment generation and revoke grants on replacement.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## terminal_site

**business** · Physical register allowed at site.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`terminal_id`|uuid|ForeignKey|no|none|FK → [terminal](#terminal).id · PROTECT|
|`site_id`|uuid|ForeignKey|no|none|FK → [site](#site).id · PROTECT|
|`enabled`|boolean|BooleanField|no|true|—|

- **Unique beyond PK** · `terminal_id, site_id`
- **Row checks** · common rules only.
- **Secondary indexes** · FK indexes · `site_id, terminal_id`
- **Validation** · Both ends must share the branch. Recheck active drawer before changing.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## document_policy

**business** · Effective numbering and presentation rules.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`installation_id`|uuid|ForeignKey|no|none|FK → [installation](#installation).id · PROTECT|
|`kind`|text|TextField|no|none|—|
|`effective_from`|date|DateField|no|none|—|
|`effective_to`|date|DateField|yes|NULL|—|
|`template_version`|bigint|BigIntegerField|no|none|—|
|`prefix`|text|TextField|no|none|—|
|`options`|jsonb|JSONField|no|none|—|

- **Unique beyond PK** · `installation_id, kind, effective_from`
- **Row checks** · template_version > 0, end after start.
- **Secondary indexes** · FK indexes
- **Validation** · Non-overlapping versions. Freeze footer, seller, logo version and print format on issue.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## number_series

**business** · Locked counter for a permitted document stream.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`year_id`|uuid|ForeignKey|no|none|FK → [fiscal_year](#fiscal_year).id · PROTECT|
|`policy_id`|uuid|ForeignKey|no|none|FK → [document_policy](#document_policy).id · PROTECT|
|`namespace`|text|TextField|no|none|—|
|`next_value`|bigint|BigIntegerField|no|1|—|

- **Unique beyond PK** · `year_id, namespace`
- **Row checks** · next_value > 0.
- **Secondary indexes** · FK indexes
- **Validation** · Approved scope encoded in immutable namespace. No counter reset on template revision.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## branch_access

**access** · Authorized branch membership.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`user_id`|uuid|ForeignKey|no|none|FK → [app_user](#app_user).id · PROTECT|
|`branch_id`|uuid|ForeignKey|no|none|FK → [branch](#branch).id · PROTECT|
|`enabled`|boolean|BooleanField|no|true|—|

- **Unique beyond PK** · `user_id, branch_id`
- **Row checks** · common rules only.
- **Secondary indexes** · FK indexes · `branch_id, user_id`
- **Validation** · Require explicit assignment for all operational roles.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## warehouse_access

**access** · Explicit warehouse membership.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`user_id`|uuid|ForeignKey|no|none|FK → [app_user](#app_user).id · PROTECT|
|`warehouse_id`|uuid|ForeignKey|no|none|FK → [warehouse](#warehouse).id · PROTECT|
|`enabled`|boolean|BooleanField|no|true|—|

- **Unique beyond PK** · `user_id, warehouse_id`
- **Row checks** · common rules only.
- **Secondary indexes** · FK indexes · `warehouse_id, user_id`
- **Validation** · Also require live parent branch access.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## terminal_grant

**synchronization** · Device registration and bounded operator authorization.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`terminal_id`|uuid|ForeignKey|no|none|FK → [terminal](#terminal).id · PROTECT|
|`site_id`|uuid|ForeignKey|no|none|FK → [site](#site).id · PROTECT|
|`user_id`|uuid|ForeignKey|no|none|FK → [app_user](#app_user).id · PROTECT|
|`generation`|bigint|BigIntegerField|no|none|—|
|`auth_epoch`|bigint|BigIntegerField|no|none|—|
|`issued_at`|timestamptz|DateTimeField|no|none|—|
|`expires_at`|timestamptz|DateTimeField|no|none|—|
|`revoked_at`|timestamptz|DateTimeField|yes|NULL|—|
|`rights`|jsonb|JSONField|no|none|—|
|`proof_ref`|text|TextField|no|none|—|

- **Unique beyond PK** · `proof_ref`
- **Row checks** · expires_at > issued_at, generation and auth_epoch positive.
- **Secondary indexes** · FK indexes · `terminal_id, user_id, expires_at`
- **Validation** · Verify site pairing, proof of possession, scope and revocation. No shared secret in catalog.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## command

**synchronization** · Global idempotency record for every authoritative command.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|input UUID|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`installation_id`|uuid|ForeignKey|no|none|FK → [installation](#installation).id · PROTECT|
|`actor_id`|uuid|ForeignKey|no|none|FK → [app_user](#app_user).id · PROTECT|
|`terminal_id`|uuid|ForeignKey|yes|NULL|FK → [terminal](#terminal).id · PROTECT|
|`site_id`|uuid|ForeignKey|yes|NULL|FK → [site](#site).id · PROTECT|
|`grant_id`|uuid|ForeignKey|yes|NULL|FK → [terminal_grant](#terminal_grant).id · PROTECT|
|`operation`|text|TextField|no|none|—|
|`payload_hash`|text|TextField|no|none|—|
|`schema_version`|bigint|BigIntegerField|no|none|—|
|`observed_at`|timestamptz|DateTimeField|yes|NULL|—|
|`business_date`|date|DateField|no|none|—|
|`state`|text|TextField|no|none|—|
|`predecessor_id`|uuid|OneToOneField|yes|NULL|FK → [command](#command).id · PROTECT|

- **Unique beyond PK** · `predecessor_id`
- **Row checks** · schema_version > 0, state posted, saved or conflict.
- **Secondary indexes** · FK indexes · `actor_id, created_at` · `site_id, business_date`
- **Validation** · Primary key equals request UUID. Compare canonical payload and ownership on every retry. Reserve and finish inside one commit.
- **Audit C** · Write once at decision. Fence identity and immutable body. Audit all replays, denials and recovery links.

## sync_submission

**synchronization** · Offline envelope and exact v1 echo material.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`command_id`|uuid|OneToOneField|no|none|FK → [command](#command).id · PROTECT|
|`shift_ref`|uuid|UUIDField|yes|NULL|—|
|`client_sequence`|bigint|BigIntegerField|yes|NULL|—|
|`frozen`|jsonb|JSONField|no|none|—|
|`envelope_version`|bigint|BigIntegerField|no|none|—|

- **Unique beyond PK** · `command_id`
- **Row checks** · envelope_version > 0, client_sequence positive if supplied.
- **Secondary indexes** · FK indexes · `shift_ref`
- **Validation** · Require bound terminal, operator, branch and sale UUID. shift_ref is a frozen client assertion resolved to the sale shift.
- **Audit C** · Write once at decision. Fence identity and immutable body. Audit all replays, denials and recovery links.

## command_result

**synchronization** · Stable success and synchronization acknowledgment.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`command_id`|uuid|OneToOneField|no|none|FK → [command](#command).id · PROTECT|
|`status`|text|TextField|no|none|—|
|`outcome`|jsonb|JSONField|no|none|—|
|`committed_at`|timestamptz|DateTimeField|no|none|—|

- **Unique beyond PK** · `command_id`
- **Row checks** · status posted or saved.
- **Secondary indexes** · FK indexes
- **Validation** · Exactly one for successful command. Store canonical effect IDs and values. Echo lives in sync_submission.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## sync_conflict

**synchronization** · Rejected command outcome and visible version.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`command_id`|uuid|OneToOneField|no|none|FK → [command](#command).id · PROTECT|
|`code`|text|TextField|no|none|—|
|`resource_ref`|text|TextField|yes|NULL|—|
|`current_version`|bigint|BigIntegerField|yes|NULL|—|
|`retryable`|boolean|BooleanField|no|false|—|
|`detail`|jsonb|JSONField|no|none|—|

- **Unique beyond PK** · `command_id`
- **Row checks** · current_version absent or nonnegative.
- **Secondary indexes** · FK indexes · `code, created_at`
- **Validation** · Mutually exclusive with success. Only scoped facts, sanitized for the owner.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## recovery_event

**synchronization** · Custody, conflict review or recovery decision.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`command_id`|uuid|ForeignKey|yes|NULL|FK → [command](#command).id · PROTECT|
|`reviewer_id`|uuid|ForeignKey|no|none|FK → [app_user](#app_user).id · PROTECT|
|`terminal_id`|uuid|ForeignKey|no|none|FK → [terminal](#terminal).id · PROTECT|
|`decision`|text|TextField|no|none|—|
|`reason`|text|TextField|no|none|—|
|`evidence_ref`|text|TextField|yes|NULL|—|

- **Unique beyond PK** · none
- **Row checks** · common rules only.
- **Secondary indexes** · FK indexes · `terminal_id, created_at`
- **Validation** · Verify manifest and ownership, preserve duplicate and unresolved evidence. Replacements link via command.predecessor.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## feed_clock

**synchronization** · Commit-ordered catalog or stock stream.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`stream`|text|TextField|no|none|—|
|`site_id`|uuid|ForeignKey|yes|NULL|FK → [site](#site).id · PROTECT|
|`high_water`|bigint|BigIntegerField|no|0|—|
|`floor`|bigint|BigIntegerField|no|0|—|

- **Unique beyond PK** · `stream, site_id NND`
- **Row checks** · 0 <= floor <= high_water.
- **Secondary indexes** · FK indexes
- **Validation** · Lock late in posting. Advance transactionally. Global masters have null site.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## feed_change

**synchronization** · Versioned incremental fact or tombstone.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`clock_id`|uuid|ForeignKey|no|none|FK → [feed_clock](#feed_clock).id · PROTECT|
|`position`|bigint|BigIntegerField|no|none|—|
|`command_id`|uuid|ForeignKey|no|none|FK → [command](#command).id · PROTECT|
|`entity`|text|TextField|no|none|—|
|`object_id`|uuid|UUIDField|no|none|—|
|`object_version`|bigint|BigIntegerField|no|none|—|
|`deleted`|boolean|BooleanField|no|false|—|

- **Unique beyond PK** · `clock_id, position`
- **Row checks** · position and object_version positive.
- **Secondary indexes** · FK indexes · `entity, object_id, object_version`
- **Validation** · Emit one ordered reference per change. Resolve only authorized fields. Retain deletion markers to floor.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## sync_cursor

**synchronization** · Last locally applied feed checkpoint.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`grant_id`|uuid|ForeignKey|no|none|FK → [terminal_grant](#terminal_grant).id · PROTECT|
|`clock_id`|uuid|ForeignKey|no|none|FK → [feed_clock](#feed_clock).id · PROTECT|
|`position`|bigint|BigIntegerField|no|0|—|
|`scope_version`|bigint|BigIntegerField|no|none|—|

- **Unique beyond PK** · `grant_id, clock_id`
- **Row checks** · position nonnegative and scope_version positive.
- **Secondary indexes** · FK indexes
- **Validation** · Advance monotonically after local commit. Rebootstrap on epoch mismatch.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## audit_event

**audit** · Immutable security and change trail.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`request_id`|uuid|UUIDField|no|none|—|
|`actor_id`|uuid|ForeignKey|yes|NULL|FK → [app_user](#app_user).id · PROTECT|
|`command_id`|uuid|ForeignKey|yes|NULL|FK → [command](#command).id · PROTECT|
|`site_id`|uuid|ForeignKey|yes|NULL|FK → [site](#site).id · PROTECT|
|`terminal_id`|uuid|ForeignKey|yes|NULL|FK → [terminal](#terminal).id · PROTECT|
|`action`|text|TextField|no|none|—|
|`subject_type`|text|TextField|no|none|—|
|`subject_id`|text|TextField|yes|NULL|—|
|`result`|text|TextField|no|none|—|
|`reason`|text|TextField|yes|NULL|—|
|`grant_version`|bigint|BigIntegerField|yes|NULL|—|
|`diff`|jsonb|JSONField|yes|NULL|—|

- **Unique beyond PK** · none
- **Row checks** · common rules only.
- **Secondary indexes** · FK indexes · `command_id, created_at` · `actor_id, created_at` · `subject_type, subject_id, created_at` · `site_id, created_at` · `request_id`
- **Validation** · Redacted diff, explicit actor or system reason. Subject ID is historical text, never a join for authorization.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## system_setting

**operations** · Installation operational limits.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`installation_id`|uuid|ForeignKey|no|none|FK → [installation](#installation).id · PROTECT|
|`code`|text|TextField|no|none|—|
|`value`|jsonb|JSONField|no|none|—|

- **Unique beyond PK** · `installation_id, code`
- **Row checks** · common rules only.
- **Secondary indexes** · FK indexes
- **Validation** · Allowlisted, typed, non-secret limits. Reject arbitrary runtime overrides.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## job

**operations** · Transactional outbox, report and import execution.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`command_id`|uuid|ForeignKey|yes|NULL|FK → [command](#command).id · PROTECT|
|`requester_id`|uuid|ForeignKey|yes|NULL|FK → [app_user](#app_user).id · PROTECT|
|`site_id`|uuid|ForeignKey|yes|NULL|FK → [site](#site).id · PROTECT|
|`task`|text|TextField|no|none|—|
|`dedupe_key`|text|TextField|no|none|—|
|`input_ref`|text|TextField|yes|NULL|—|
|`state`|text|TextField|no|none|—|
|`attempts`|bigint|BigIntegerField|no|0|—|
|`run_after`|timestamptz|DateTimeField|no|none|—|
|`lease_until`|timestamptz|DateTimeField|yes|NULL|—|
|`lease_token`|uuid|UUIDField|yes|NULL|—|
|`result_ref`|text|TextField|yes|NULL|—|
|`error_code`|text|TextField|yes|NULL|—|

- **Unique beyond PK** · `task, dedupe_key`
- **Row checks** · attempts >= 0, lease pair both present or both absent.
- **Secondary indexes** · FK indexes · `state, run_after` · `state, lease_until`
- **Validation** · Constrain state machine. Check scope again on execution and result access. Keep delivery identity after payload expiry.
- **Audit S** · Lifecycle state. Audit creation, access changes and expiration. Purge only under retention rules after references and retry holds clear.

## notification_preference

**operations** · Per-user channel selection.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`user_id`|uuid|ForeignKey|no|none|FK → [app_user](#app_user).id · PROTECT|
|`event_type`|text|TextField|no|none|—|
|`channel`|text|TextField|no|none|—|
|`enabled`|boolean|BooleanField|no|true|—|

- **Unique beyond PK** · `user_id, event_type, channel`
- **Row checks** · common rules only.
- **Secondary indexes** · FK indexes
- **Validation** · Allow only supported channels and verified destinations.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## notification

**operations** · Persistent inbox and read marker.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`user_id`|uuid|ForeignKey|no|none|FK → [app_user](#app_user).id · PROTECT|
|`site_id`|uuid|ForeignKey|yes|NULL|FK → [site](#site).id · PROTECT|
|`event_key`|text|TextField|no|none|—|
|`summary`|text|TextField|no|none|—|
|`read_at`|timestamptz|DateTimeField|yes|NULL|—|

- **Unique beyond PK** · `user_id, event_key`
- **Row checks** · read_at absent or >= created_at.
- **Secondary indexes** · FK indexes · `user_id, read_at, created_at`
- **Validation** · Reauthorize original resource. User may only advance own read marker.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## tax_policy

**taxation** · Approved effective GST configuration.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`registration_id`|uuid|ForeignKey|yes|NULL|FK → [registration](#registration).id · PROTECT|
|`effective_from`|date|DateField|no|none|—|
|`effective_to`|date|DateField|yes|NULL|—|
|`jurisdiction`|text|TextField|no|none|—|
|`rounding_rule`|text|TextField|no|none|—|
|`components`|jsonb|JSONField|no|none|—|

- **Unique beyond PK** · `registration_id, jurisdiction, effective_from NND`
- **Row checks** · end after start.
- **Secondary indexes** · FK indexes
- **Validation** · Non-overlapping rule versions including unregistered case. Publish only after review.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## tax_class

**taxation** · Goods or services classification.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`system`|text|TextField|no|none|—|
|`code`|text|TextField|no|none|—|
|`description`|text|TextField|no|none|—|

- **Unique beyond PK** · `system, code`
- **Row checks** · system HSN or SAC.
- **Secondary indexes** · none
- **Validation** · Keep leading zeros, verify codes and exempt states with advisers.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## tax_rate

**taxation** · Component rates by class and period.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`policy_id`|uuid|ForeignKey|no|none|FK → [tax_policy](#tax_policy).id · PROTECT|
|`classification_id`|uuid|ForeignKey|no|none|FK → [tax_class](#tax_class).id · PROTECT|
|`component`|text|TextField|no|none|—|
|`starts`|date|DateField|no|none|—|
|`ends`|date|DateField|yes|NULL|—|
|`percent`|numeric(9,6)|DecimalField(9,6)|no|none|—|

- **Unique beyond PK** · `policy_id, classification_id, component, starts`
- **Row checks** · percent between 0 and 100, end after start.
- **Secondary indexes** · FK indexes
- **Validation** · No overlapping interval in one policy, class and component. Distinguish zero from missing.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## category

**catalog** · Recursive category including subcategories.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`parent_id`|uuid|ForeignKey|yes|NULL|FK → [category](#category).id · PROTECT|
|`name`|text|TextField|no|none|—|
|`description`|text|TextField|yes|NULL|—|
|`normalized`|text|TextField|no|none|—|
|`active`|boolean|BooleanField|no|true|—|

- **Unique beyond PK** · `parent_id, normalized NND`
- **Row checks** · parent absent or different from id.
- **Secondary indexes** · FK indexes
- **Validation** · Lock tree while moving. Reject cycles, missing ancestors and disabled parents.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## brand

**catalog** · Brand directory.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`name`|text|TextField|no|none|—|
|`normalized`|text|TextField|no|none|—|

- **Unique beyond PK** · `normalized`
- **Row checks** · common rules only.
- **Secondary indexes** · none
- **Validation** · Trim and normalize before comparing.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## unit

**catalog** · Base or sale unit.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`code`|text|TextField|no|none|—|
|`dimension`|text|TextField|no|none|—|
|`scale`|integer|IntegerField|no|none|—|

- **Unique beyond PK** · `code`
- **Row checks** · scale between 0 and 6.
- **Secondary indexes** · none
- **Validation** · Whole pieces use scale zero. Match conversion dimension.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## product

**catalog** · Product family and descriptive facts.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`name`|text|TextField|no|none|—|
|`category_id`|uuid|ForeignKey|yes|NULL|FK → [category](#category).id · PROTECT|
|`brand_id`|uuid|ForeignKey|yes|NULL|FK → [brand](#brand).id · PROTECT|
|`image_key`|text|TextField|yes|NULL|—|
|`description`|text|TextField|yes|NULL|—|

- **Unique beyond PK** · none
- **Row checks** · common rules only.
- **Secondary indexes** · FK indexes · `category_id, name` · `brand_id, name`
- **Validation** · Validate hierarchy and private image asset. Real selling identity is sku.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## sku

**catalog** · One sellable product or variant.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`product_id`|uuid|ForeignKey|no|none|FK → [product](#product).id · PROTECT|
|`code`|text|TextField|no|none|—|
|`normalized`|text|TextField|no|none|—|
|`variant`|jsonb|JSONField|yes|NULL|—|
|`base_unit_id`|uuid|ForeignKey|no|none|FK → [unit](#unit).id · PROTECT|
|`tax_class_id`|uuid|ForeignKey|yes|NULL|FK → [tax_class](#tax_class).id · PROTECT|
|`tracking`|text|TextField|no|none|—|
|`min_qty`|numeric(20,6)|DecimalField(20,6)|no|0|—|
|`reorder_qty`|numeric(20,6)|DecimalField(20,6)|no|0|—|
|`active`|boolean|BooleanField|no|true|—|

- **Unique beyond PK** · `normalized`
- **Row checks** · min_qty >= 0, reorder_qty >= min_qty, tracking none, batch, serial or both.
- **Secondary indexes** · FK indexes · `product_id, active`
- **Validation** · Single default SKU for simple articles. Require tracking history and base unit stability. Archive under all-site stock lock.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## unit_conversion

**catalog** · Exact SKU pack conversion.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`sku_id`|uuid|ForeignKey|no|none|FK → [sku](#sku).id · PROTECT|
|`unit_id`|uuid|ForeignKey|no|none|FK → [unit](#unit).id · PROTECT|
|`numerator`|bigint|BigIntegerField|no|none|—|
|`denominator`|bigint|BigIntegerField|no|none|—|
|`valid_from`|timestamptz|DateTimeField|no|none|—|
|`valid_to`|timestamptz|DateTimeField|yes|NULL|—|

- **Unique beyond PK** · `sku_id, unit_id, valid_from`
- **Row checks** · both factors positive, end after start.
- **Secondary indexes** · FK indexes
- **Validation** · Non-overlap. Multiply by numerator and divide by denominator, reject unrepresentable quantities.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## barcode

**catalog** · Primary and alternate scan strings.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`sku_id`|uuid|ForeignKey|no|none|FK → [sku](#sku).id · PROTECT|
|`value`|text|TextField|no|none|—|
|`primary_code`|boolean|BooleanField|no|false|—|

- **Unique beyond PK** · `value` · `sku_id where primary_code=true`
- **Row checks** · nonempty exact text.
- **Secondary indexes** · FK indexes · `sku_id`
- **Validation** · Keep case and zeros. No reassignment of archived codes without reviewed migration.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## price_list

**catalog** · Retail, wholesale, MRP or reference purchase price series.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`code`|text|TextField|no|none|—|
|`purpose`|text|TextField|no|none|—|
|`currency`|text|TextField|no|INR|—|
|`active`|boolean|BooleanField|no|true|—|

- **Unique beyond PK** · `code`
- **Row checks** · currency INR, purpose retail, wholesale, customer, MRP or reference.
- **Secondary indexes** · none
- **Validation** · Require price purpose and permitted audience. Purchase display cost is never historical COGS.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## price

**catalog** · Effective versioned price history.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`sku_id`|uuid|ForeignKey|no|none|FK → [sku](#sku).id · PROTECT|
|`list_id`|uuid|ForeignKey|no|none|FK → [price_list](#price_list).id · PROTECT|
|`site_id`|uuid|ForeignKey|yes|NULL|FK → [site](#site).id · PROTECT|
|`amount`|numeric(24,8)|DecimalField(24,8)|no|none|—|
|`starts`|timestamptz|DateTimeField|no|none|—|
|`ends`|timestamptz|DateTimeField|yes|NULL|—|
|`reason`|text|TextField|no|none|—|

- **Unique beyond PK** · `sku_id, list_id, site_id, starts NND`
- **Row checks** · amount >= 0, end after start.
- **Secondary indexes** · FK indexes · `list_id, site_id, starts`
- **Validation** · No interval overlap per scope, including global. Only close and supersede, preserve old value.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## lot

**catalog** · SKU-specific batch and dates.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`sku_id`|uuid|ForeignKey|no|none|FK → [sku](#sku).id · PROTECT|
|`code`|text|TextField|no|none|—|
|`manufactured`|date|DateField|yes|NULL|—|
|`expiry`|date|DateField|yes|NULL|—|

- **Unique beyond PK** · `sku_id, code`
- **Row checks** · expiry absent or not before manufacture.
- **Secondary indexes** · FK indexes · `expiry, sku_id`
- **Validation** · Preserve origin. Reject incompatible facts for an existing batch.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## serial

**catalog** · Individual serialized unit.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`sku_id`|uuid|ForeignKey|no|none|FK → [sku](#sku).id · PROTECT|
|`code`|text|TextField|no|none|—|
|`lot_id`|uuid|ForeignKey|yes|NULL|FK → [lot](#lot).id · PROTECT|

- **Unique beyond PK** · `sku_id, code`
- **Row checks** · common rules only.
- **Secondary indexes** · FK indexes · `code`
- **Validation** · Validate same SKU and unique live custody. Resolve broader serial uniqueness before import.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## party

**parties** · Customer or supplier identity shared across trades.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`name`|text|TextField|no|none|—|
|`phone`|text|TextField|yes|NULL|—|
|`email`|text|TextField|yes|NULL|—|
|`gstin`|text|TextField|yes|NULL|—|
|`active`|boolean|BooleanField|no|true|—|

- **Unique beyond PK** · none
- **Row checks** · common rules only.
- **Secondary indexes** · `name` · `phone` · `gstin`
- **Validation** · Normalize contacts. Require legal verification for registered identity. A walk-in may have no party.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## party_address

**parties** · Customer and supplier addresses.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`party_id`|uuid|ForeignKey|no|none|FK → [party](#party).id · PROTECT|
|`kind`|text|TextField|no|none|—|
|`address`|text|TextField|no|none|—|
|`state_code`|text|TextField|no|none|—|
|`postal_code`|text|TextField|yes|NULL|—|
|`is_default`|boolean|BooleanField|no|false|—|

- **Unique beyond PK** · `party_id, kind where is_default=true`
- **Row checks** · common rules only.
- **Secondary indexes** · FK indexes · `party_id, kind`
- **Validation** · Allow multiple addresses, freeze the selected version on issue.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## customer

**parties** · Customer terms and pricing.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`party_id`|uuid|OneToOneField|no|none|FK → [party](#party).id · PROTECT|
|`list_id`|uuid|ForeignKey|yes|NULL|FK → [price_list](#price_list).id · PROTECT|
|`discount`|numeric(9,6)|DecimalField(9,6)|no|0|—|
|`credit_limit`|bigint|BigIntegerField|yes|NULL|—|

- **Unique beyond PK** · `party_id`
- **Row checks** · discount between 0 and 100, limit nonnegative if set.
- **Secondary indexes** · FK indexes
- **Validation** · Verify approved credit and customer-specific pricing at sale.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## supplier

**parties** · Supplier trade terms.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`party_id`|uuid|OneToOneField|no|none|FK → [party](#party).id · PROTECT|
|`terms_days`|integer|IntegerField|yes|NULL|—|
|`reference`|text|TextField|yes|NULL|—|

- **Unique beyond PK** · `party_id` · `reference`
- **Row checks** · terms_days absent or nonnegative.
- **Secondary indexes** · FK indexes
- **Validation** · Verify supplier invoice identity independently of display name.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## purchase_order

**purchasing** · Supplier commitment.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`supplier_id`|uuid|ForeignKey|no|none|FK → [supplier](#supplier).id · PROTECT|
|`site_id`|uuid|ForeignKey|no|none|FK → [site](#site).id · PROTECT|
|`command_id`|uuid|OneToOneField|no|none|FK → [command](#command).id · PROTECT|
|`reference`|text|TextField|no|none|—|
|`ordered`|date|DateField|no|none|—|
|`state`|text|TextField|no|none|—|
|`currency`|text|TextField|no|INR|—|

- **Unique beyond PK** · `supplier_id, reference` · `command_id`
- **Row checks** · currency INR, state draft, submitted, approved, receiving, complete or cancelled.
- **Secondary indexes** · FK indexes · `site_id, state, ordered`
- **Validation** · Approval freezes the line versions. Cumulative receipt and cancellation are checked under lock.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## order_line

**purchasing** · Promised unit, discount, tax and quantity.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`order_id`|uuid|ForeignKey|no|none|FK → [purchase_order](#purchase_order).id · PROTECT|
|`line_no`|integer|IntegerField|no|none|—|
|`sku_id`|uuid|ForeignKey|no|none|FK → [sku](#sku).id · PROTECT|
|`unit_id`|uuid|ForeignKey|no|none|FK → [unit](#unit).id · PROTECT|
|`quantity`|numeric(20,6)|DecimalField(20,6)|no|none|—|
|`base_qty`|numeric(20,6)|DecimalField(20,6)|no|none|—|
|`unit_cost`|numeric(24,8)|DecimalField(24,8)|no|none|—|
|`discount`|numeric(9,6)|DecimalField(9,6)|no|0|—|
|`expected_tax`|jsonb|JSONField|no|none|—|

- **Unique beyond PK** · `order_id, line_no`
- **Row checks** · line_no and quantities positive, cost nonnegative, discount 0..100.
- **Secondary indexes** · FK indexes · `sku_id, order_id`
- **Validation** · Freeze conversion and price on submission. Compare totals in base units.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## approval

**purchasing** · Order decision log.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`order_id`|uuid|ForeignKey|no|none|FK → [purchase_order](#purchase_order).id · PROTECT|
|`actor_id`|uuid|ForeignKey|no|none|FK → [app_user](#app_user).id · PROTECT|
|`command_id`|uuid|OneToOneField|no|none|FK → [command](#command).id · PROTECT|
|`order_version`|bigint|BigIntegerField|no|none|—|
|`decision`|text|TextField|no|none|—|
|`reason`|text|TextField|no|none|—|

- **Unique beyond PK** · `order_id, order_version` · `command_id`
- **Row checks** · decision approve or reject.
- **Secondary indexes** · FK indexes
- **Validation** · Verify approval authority and separation of duties. Reject stale decision.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## goods_receipt

**purchasing** · Accepted delivery including unbilled goods.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`order_id`|uuid|ForeignKey|no|none|FK → [purchase_order](#purchase_order).id · PROTECT|
|`command_id`|uuid|OneToOneField|no|none|FK → [command](#command).id · PROTECT|
|`reference`|text|TextField|no|none|—|
|`received_at`|timestamptz|DateTimeField|no|none|—|
|`received_on`|date|DateField|no|none|—|

- **Unique beyond PK** · `order_id, reference` · `command_id`
- **Row checks** · common rules only.
- **Secondary indexes** · FK indexes · `received_on, order_id`
- **Validation** · Normalize delivery reference. Verify approved order version and receiving site.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## receipt_line

**purchasing** · Physical receipt against one order line.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`receipt_id`|uuid|ForeignKey|no|none|FK → [goods_receipt](#goods_receipt).id · PROTECT|
|`order_line_id`|uuid|ForeignKey|no|none|FK → [order_line](#order_line).id · PROTECT|
|`line_no`|integer|IntegerField|no|none|—|
|`base_qty`|numeric(20,6)|DecimalField(20,6)|no|none|—|
|`lot_id`|uuid|ForeignKey|yes|NULL|FK → [lot](#lot).id · PROTECT|
|`serial_id`|uuid|ForeignKey|yes|NULL|FK → [serial](#serial).id · PROTECT|

- **Unique beyond PK** · `receipt_id, line_no`
- **Row checks** · line_no and base_qty positive.
- **Secondary indexes** · FK indexes · `order_line_id, receipt_id`
- **Validation** · Match order and SKU. Split by batch or serial. Sum receipts under line lock.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## pos_shift

**pos** · Drawer session and close evidence.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`operator_id`|uuid|ForeignKey|no|none|FK → [app_user](#app_user).id · PROTECT|
|`terminal_id`|uuid|ForeignKey|no|none|FK → [terminal](#terminal).id · PROTECT|
|`site_id`|uuid|ForeignKey|no|none|FK → [site](#site).id · PROTECT|
|`open_command_id`|uuid|OneToOneField|no|none|FK → [command](#command).id · PROTECT|
|`close_command_id`|uuid|OneToOneField|yes|NULL|FK → [command](#command).id · PROTECT|
|`currency`|text|TextField|no|INR|—|
|`opened_at`|timestamptz|DateTimeField|no|none|—|
|`closed_at`|timestamptz|DateTimeField|yes|NULL|—|
|`opening`|bigint|BigIntegerField|no|none|—|
|`counted`|bigint|BigIntegerField|yes|NULL|—|
|`expected`|bigint|BigIntegerField|yes|NULL|—|
|`variance`|bigint|BigIntegerField|yes|NULL|—|

- **Unique beyond PK** · `open_command_id` · `close_command_id` · `operator_id, terminal_id, site_id, currency where closed_at IS NULL`
- **Row checks** · opening >= 0, currency INR, close group all null or all present with counted >= 0 and variance = counted minus expected and closed_at >= opened_at.
- **Secondary indexes** · FK indexes · `site_id, opened_at`
- **Validation** · Close once. Confirm terminal pairing, pending transactions and manual exceptions. Freeze close facts.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## cart

**pos** · Optional resumable held cart on server.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|input UUID|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`operator_id`|uuid|ForeignKey|no|none|FK → [app_user](#app_user).id · PROTECT|
|`site_id`|uuid|ForeignKey|no|none|FK → [site](#site).id · PROTECT|
|`terminal_id`|uuid|ForeignKey|no|none|FK → [terminal](#terminal).id · PROTECT|
|`kind`|text|TextField|no|none|—|
|`state`|text|TextField|no|none|—|
|`payload`|jsonb|JSONField|no|none|—|
|`expires_at`|timestamptz|DateTimeField|yes|NULL|—|

- **Unique beyond PK** · none
- **Row checks** · state held, resumed, converted or cancelled.
- **Secondary indexes** · FK indexes · `operator_id, site_id, terminal_id, state`
- **Validation** · Opt-in server handoff only. Client UUID retained. Typed cart JSON, no stock or posting rights. Lock before conversion.
- **Audit S** · Lifecycle state. Audit creation, access changes and expiration. Purge only under retention rules after references and retry holds clear.

## document

**billing** · Issued invoice, receipt, estimate, note, challan or supplier document.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`command_id`|uuid|ForeignKey|no|none|FK → [command](#command).id · PROTECT|
|`effect`|integer|IntegerField|no|none|—|
|`site_id`|uuid|ForeignKey|no|none|FK → [site](#site).id · PROTECT|
|`party_id`|uuid|ForeignKey|yes|NULL|FK → [party](#party).id · PROTECT|
|`registration_id`|uuid|ForeignKey|yes|NULL|FK → [registration](#registration).id · PROTECT|
|`series_id`|uuid|ForeignKey|yes|NULL|FK → [number_series](#number_series).id · PROTECT|
|`sequence`|bigint|BigIntegerField|yes|NULL|—|
|`number`|text|TextField|no|none|—|
|`kind`|text|TextField|no|none|—|
|`original_id`|uuid|ForeignKey|yes|NULL|FK → [document](#document).id · PROTECT|
|`direction`|integer|IntegerField|no|none|—|
|`business_date`|date|DateField|no|none|—|
|`issued_at`|timestamptz|DateTimeField|no|none|—|
|`currency`|text|TextField|no|INR|—|
|`gross`|bigint|BigIntegerField|no|none|—|
|`discount`|bigint|BigIntegerField|no|none|—|
|`taxable`|bigint|BigIntegerField|no|none|—|
|`tax`|bigint|BigIntegerField|no|none|—|
|`total`|bigint|BigIntegerField|no|none|—|

- **Unique beyond PK** · `command_id, effect` · `series_id, sequence` · `series_id, number`
- **Row checks** · direction in -1,0,1, currency INR, sequence and series paired, sequence positive, gross and discount nonnegative, total = taxable + tax, taxable and tax nonnegative.
- **Secondary indexes** · FK indexes · `site_id, business_date, kind` · `party_id, business_date` · `original_id`
- **Validation** · Amounts are magnitudes. Direction gives net receivable sign. Validate mandatory internal numbering or external supplier identity. Corrections append.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## document_line

**billing** · Frozen sale, purchase invoice or return line.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`document_id`|uuid|ForeignKey|no|none|FK → [document](#document).id · PROTECT|
|`line_no`|integer|IntegerField|no|none|—|
|`original_line_id`|uuid|ForeignKey|yes|NULL|FK → [document_line](#document_line).id · PROTECT|
|`sku_id`|uuid|ForeignKey|yes|NULL|FK → [sku](#sku).id · PROTECT|
|`label`|text|TextField|no|none|—|
|`unit_id`|uuid|ForeignKey|yes|NULL|FK → [unit](#unit).id · PROTECT|
|`quantity`|numeric(20,6)|DecimalField(20,6)|no|none|—|
|`base_qty`|numeric(20,6)|DecimalField(20,6)|no|none|—|
|`rate`|numeric(24,8)|DecimalField(24,8)|no|none|—|
|`gross`|bigint|BigIntegerField|no|none|—|
|`discount`|bigint|BigIntegerField|no|none|—|
|`taxable`|bigint|BigIntegerField|no|none|—|
|`tax`|bigint|BigIntegerField|no|none|—|
|`amount`|bigint|BigIntegerField|no|none|—|
|`tax_code`|text|TextField|yes|NULL|—|
|`facts`|jsonb|JSONField|no|none|—|

- **Unique beyond PK** · `document_id, line_no`
- **Row checks** · line_no, quantity and base_qty positive, rate >= 0, 0 <= discount <= gross, taxable and tax nonnegative, amount = taxable + tax.
- **Secondary indexes** · FK indexes · `sku_id, document_id` · `original_line_id`
- **Validation** · One issue line per SKU or authorized non-stock charge. Freeze units, prices and tax basis. Header totals must tie.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## snapshot

**billing** · Versioned immutable print envelope.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`document_id`|uuid|OneToOneField|no|none|FK → [document](#document).id · PROTECT|
|`format_version`|integer|IntegerField|no|none|—|
|`body`|jsonb|JSONField|no|none|—|
|`content_hash`|text|TextField|no|none|—|
|`template_version`|bigint|BigIntegerField|no|none|—|

- **Unique beyond PK** · `document_id`
- **Row checks** · format_version and template_version positive.
- **Secondary indexes** · FK indexes
- **Validation** · Freeze seller, customer, address, logo version, lines, tax, price, currency, issue tenders, initial balance and paper. Authorize every reprint.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## document_event

**billing** · Issue, conversion, void or reprint trail.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`document_id`|uuid|ForeignKey|no|none|FK → [document](#document).id · PROTECT|
|`command_id`|uuid|ForeignKey|no|none|FK → [command](#command).id · PROTECT|
|`event`|text|TextField|no|none|—|
|`reason`|text|TextField|yes|NULL|—|
|`related_id`|uuid|ForeignKey|yes|NULL|FK → [document](#document).id · PROTECT|

- **Unique beyond PK** · `document_id, command_id, event`
- **Row checks** · common rules only.
- **Secondary indexes** · FK indexes · `document_id, created_at`
- **Validation** · Conversion and cancellation require existing source and approved compensating records. No edit of issue facts.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## discount

**billing** · Price concession and authorization evidence.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`document_id`|uuid|ForeignKey|no|none|FK → [document](#document).id · PROTECT|
|`line_id`|uuid|ForeignKey|yes|NULL|FK → [document_line](#document_line).id · PROTECT|
|`ordinal`|integer|IntegerField|no|none|—|
|`kind`|text|TextField|no|none|—|
|`percent`|numeric(9,6)|DecimalField(9,6)|yes|NULL|—|
|`amount`|bigint|BigIntegerField|yes|NULL|—|
|`code`|text|TextField|yes|NULL|—|
|`approved_by_id`|uuid|ForeignKey|yes|NULL|FK → [app_user](#app_user).id · PROTECT|

- **Unique beyond PK** · `document_id, line_id, ordinal NND`
- **Row checks** · ordinal positive, percent 0..100 if present, amount nonnegative if present, rate or amount present.
- **Secondary indexes** · FK indexes
- **Validation** · Header stores intent. Line allocations sum to final discount. Check cap, reason and override.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## tax_fact

**billing** · Posted line component or reversals.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`line_id`|uuid|ForeignKey|no|none|FK → [document_line](#document_line).id · PROTECT|
|`component`|text|TextField|no|none|—|
|`rate_id`|uuid|ForeignKey|yes|NULL|FK → [tax_rate](#tax_rate).id · PROTECT|
|`percent`|numeric(9,6)|DecimalField(9,6)|no|none|—|
|`basis`|bigint|BigIntegerField|no|none|—|
|`amount`|bigint|BigIntegerField|no|none|—|
|`jurisdiction`|text|TextField|no|none|—|
|`rule_version`|text|TextField|no|none|—|
|`direction`|integer|IntegerField|no|none|—|

- **Unique beyond PK** · `line_id, component`
- **Row checks** · basis and amount nonnegative, 0 <= percent <= 100, direction -1 or 1.
- **Secondary indexes** · FK indexes · `component, jurisdiction, created_at`
- **Validation** · Freeze tax components and evidence. Rate may be absent only for approved exceptions. Sum components against line tax.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## sale

**sales** · Commercial sale, one issued primary document.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|cart UUID|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`document_id`|uuid|OneToOneField|no|none|FK → [document](#document).id · PROTECT|
|`cart_uuid`|uuid|UUIDField|no|none|—|
|`shift_id`|uuid|ForeignKey|yes|NULL|FK → [pos_shift](#pos_shift).id · PROTECT|
|`operator_id`|uuid|ForeignKey|no|none|FK → [app_user](#app_user).id · PROTECT|
|`terminal_id`|uuid|ForeignKey|no|none|FK → [terminal](#terminal).id · PROTECT|
|`customer_id`|uuid|ForeignKey|yes|NULL|FK → [customer](#customer).id · PROTECT|
|`tax_mode`|text|TextField|no|none|—|
|`region`|text|TextField|no|none|—|
|`provisional_ref`|text|TextField|yes|NULL|—|

- **Unique beyond PK** · `document_id` · `cart_uuid`
- **Row checks** · tax_mode inclusive or exclusive.
- **Secondary indexes** · FK indexes · `shift_id, created_at` · `terminal_id, created_at`
- **Validation** · Require applicable shift and party consistency. Offline ID equals cart UUID and command ID. Receipts printed again use same sale.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## goods_return

**sales** · Customer return or purchase return header.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`original_id`|uuid|ForeignKey|no|none|FK → [document](#document).id · PROTECT|
|`credit_id`|uuid|OneToOneField|no|none|FK → [document](#document).id · PROTECT|
|`command_id`|uuid|OneToOneField|no|none|FK → [command](#command).id · PROTECT|
|`reason`|text|TextField|no|none|—|
|`side`|text|TextField|no|none|—|

- **Unique beyond PK** · `credit_id` · `command_id`
- **Row checks** · original differs from credit, side customer or supplier.
- **Secondary indexes** · FK indexes · `original_id, created_at`
- **Validation** · Credit must reference same original and party. Lock original. Only full reversal until policy approval.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## return_item

**sales** · Returned quantity and destination decision.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`return_id`|uuid|ForeignKey|no|none|FK → [goods_return](#goods_return).id · PROTECT|
|`credit_line_id`|uuid|OneToOneField|no|none|FK → [document_line](#document_line).id · PROTECT|
|`original_line_id`|uuid|ForeignKey|no|none|FK → [document_line](#document_line).id · PROTECT|
|`disposition`|text|TextField|no|none|—|

- **Unique beyond PK** · `credit_line_id` · `return_id, original_line_id`
- **Row checks** · common rules only.
- **Secondary indexes** · FK indexes · `original_line_id`
- **Validation** · Quantity comes from credit line. Match original SKU and cumulative eligible units. Movement handles lot splits.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## supplier_invoice

**matching** · Supplier bill identity and due date.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`document_id`|uuid|OneToOneField|no|none|FK → [document](#document).id · PROTECT|
|`supplier_id`|uuid|ForeignKey|no|none|FK → [supplier](#supplier).id · PROTECT|
|`invoice_key`|text|TextField|no|none|—|
|`invoice_date`|date|DateField|no|none|—|
|`due`|date|DateField|yes|NULL|—|

- **Unique beyond PK** · `document_id` · `supplier_id, invoice_key`
- **Row checks** · due absent or >= invoice_date.
- **Secondary indexes** · FK indexes · `supplier_id, due`
- **Validation** · Verify party, normalized external identity and registration period. Retain source file by private asset key in snapshot.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## receipt_match

**matching** · Many-to-many invoice to delivery matching.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`line_id`|uuid|ForeignKey|no|none|FK → [document_line](#document_line).id · PROTECT|
|`receipt_line_id`|uuid|ForeignKey|no|none|FK → [receipt_line](#receipt_line).id · PROTECT|
|`base_qty`|numeric(20,6)|DecimalField(20,6)|no|none|—|

- **Unique beyond PK** · `line_id, receipt_line_id`
- **Row checks** · base_qty positive.
- **Secondary indexes** · FK indexes · `receipt_line_id, line_id`
- **Validation** · Lock both records. Same supplier, site, SKU and compatible quantities. Prevent double invoicing.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## stock_balance

**inventory** · Locked projection per stock bucket.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`site_id`|uuid|ForeignKey|no|none|FK → [site](#site).id · PROTECT|
|`sku_id`|uuid|ForeignKey|no|none|FK → [sku](#sku).id · PROTECT|
|`lot_id`|uuid|ForeignKey|yes|NULL|FK → [lot](#lot).id · PROTECT|
|`serial_id`|uuid|ForeignKey|yes|NULL|FK → [serial](#serial).id · PROTECT|
|`condition`|text|TextField|no|none|—|
|`quantity`|numeric(20,6)|DecimalField(20,6)|no|0|—|

- **Unique beyond PK** · `site_id, sku_id, lot_id, serial_id, condition NND` · `serial_id where quantity>0 AND serial IS NOT NULL`
- **Row checks** · quantity >= 0, serial implies quantity 0 or 1, condition saleable, damaged or quarantine.
- **Secondary indexes** · FK indexes · `sku_id, site_id` · `site_id, condition, sku_id`
- **Validation** · Only ledger commands change balance. Lot and serial must match SKU and each other. Keep zero buckets.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## transfer

**inventory** · Two-site stock transfer.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`from_site_id`|uuid|ForeignKey|no|none|FK → [site](#site).id · PROTECT|
|`to_site_id`|uuid|ForeignKey|no|none|FK → [site](#site).id · PROTECT|
|`requested_id`|uuid|OneToOneField|no|none|FK → [command](#command).id · PROTECT|
|`decided_id`|uuid|OneToOneField|yes|NULL|FK → [command](#command).id · PROTECT|
|`state`|text|TextField|no|none|—|
|`reason`|text|TextField|no|none|—|

- **Unique beyond PK** · `requested_id` · `decided_id`
- **Row checks** · different sites, state requested, rejected, cancelled or posted.
- **Secondary indexes** · FK indexes · `from_site_id, state` · `to_site_id, state`
- **Validation** · Authorize both scopes, freeze items at submission, decide once. No in-transit assumption.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## transfer_item

**inventory** · Requested source and target quantities.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`transfer_id`|uuid|ForeignKey|no|none|FK → [transfer](#transfer).id · PROTECT|
|`line_no`|integer|IntegerField|no|none|—|
|`source_id`|uuid|ForeignKey|no|none|FK → [stock_balance](#stock_balance).id · PROTECT|
|`target_id`|uuid|ForeignKey|no|none|FK → [stock_balance](#stock_balance).id · PROTECT|
|`quantity`|numeric(20,6)|DecimalField(20,6)|no|none|—|
|`expected_version`|bigint|BigIntegerField|no|none|—|

- **Unique beyond PK** · `transfer_id, line_no`
- **Row checks** · source differs from target, quantity and line_no positive, expected_version positive.
- **Secondary indexes** · FK indexes · `source_id, target_id`
- **Validation** · Match item identity and condition and endpoint sites. Exactly two opposite movements on completion.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## stock_count

**inventory** · Physical count session.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`site_id`|uuid|ForeignKey|no|none|FK → [site](#site).id · PROTECT|
|`opened_id`|uuid|OneToOneField|no|none|FK → [command](#command).id · PROTECT|
|`posted_id`|uuid|OneToOneField|yes|NULL|FK → [command](#command).id · PROTECT|
|`status`|text|TextField|no|none|—|
|`reason`|text|TextField|no|none|—|
|`counted_on`|date|DateField|no|none|—|

- **Unique beyond PK** · `opened_id` · `posted_id`
- **Row checks** · status open, cancelled or reconciled.
- **Secondary indexes** · FK indexes · `site_id, status, counted_on`
- **Validation** · Specify count scope and treatment of new buckets. Approve observed variances before posting.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## count_item

**inventory** · Expected versus observed quantity.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`count_id`|uuid|ForeignKey|no|none|FK → [stock_count](#stock_count).id · PROTECT|
|`balance_id`|uuid|ForeignKey|no|none|FK → [stock_balance](#stock_balance).id · PROTECT|
|`expected_version`|bigint|BigIntegerField|no|none|—|
|`expected`|numeric(20,6)|DecimalField(20,6)|no|none|—|
|`observed`|numeric(20,6)|DecimalField(20,6)|yes|NULL|—|
|`observer_id`|uuid|ForeignKey|yes|NULL|FK → [app_user](#app_user).id · PROTECT|
|`observed_at`|timestamptz|DateTimeField|yes|NULL|—|

- **Unique beyond PK** · `count_id, balance_id`
- **Row checks** · expected >= 0, version positive, observation fields all null or all present with observed >= 0.
- **Secondary indexes** · FK indexes · `balance_id, count_id`
- **Validation** · One observation per bucket and count. Lock version and demand recount on change.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## adjustment

**inventory** · Approved opening, correction, damage or waste.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`command_id`|uuid|OneToOneField|no|none|FK → [command](#command).id · PROTECT|
|`site_id`|uuid|ForeignKey|no|none|FK → [site](#site).id · PROTECT|
|`reason`|text|TextField|no|none|—|
|`kind`|text|TextField|no|none|—|
|`approver_id`|uuid|ForeignKey|yes|NULL|FK → [app_user](#app_user).id · PROTECT|

- **Unique beyond PK** · `command_id`
- **Row checks** · kind opening, in, out, correction, damage, waste or release.
- **Secondary indexes** · FK indexes · `site_id, created_at`
- **Validation** · Reason and authority mandatory. Opening permitted once per bucket before activity. Reverse by new order.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## adjustment_item

**inventory** · Effect intent for one stock bucket.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`adjustment_id`|uuid|ForeignKey|no|none|FK → [adjustment](#adjustment).id · PROTECT|
|`balance_id`|uuid|ForeignKey|no|none|FK → [stock_balance](#stock_balance).id · PROTECT|
|`expected_version`|bigint|BigIntegerField|no|none|—|
|`delta`|numeric(20,6)|DecimalField(20,6)|no|none|—|

- **Unique beyond PK** · `adjustment_id, balance_id`
- **Row checks** · delta nonzero, expected_version positive.
- **Secondary indexes** · FK indexes · `balance_id, adjustment_id`
- **Validation** · Compare current quantity for absolute edits. Require opposite legs on reclassification.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## stock_move

**inventory** · Append-only signed inventory ledger.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`command_id`|uuid|ForeignKey|no|none|FK → [command](#command).id · PROTECT|
|`effect`|integer|IntegerField|no|none|—|
|`balance_id`|uuid|ForeignKey|no|none|FK → [stock_balance](#stock_balance).id · PROTECT|
|`bucket_version`|bigint|BigIntegerField|no|none|—|
|`delta`|numeric(20,6)|DecimalField(20,6)|no|none|—|
|`after_qty`|numeric(20,6)|DecimalField(20,6)|no|none|—|
|`business_date`|date|DateField|no|none|—|
|`reason`|text|TextField|no|none|—|
|`receipt_line_id`|uuid|ForeignKey|yes|NULL|FK → [receipt_line](#receipt_line).id · PROTECT|
|`document_line_id`|uuid|ForeignKey|yes|NULL|FK → [document_line](#document_line).id · PROTECT|
|`transfer_item_id`|uuid|ForeignKey|yes|NULL|FK → [transfer_item](#transfer_item).id · PROTECT|
|`count_item_id`|uuid|ForeignKey|yes|NULL|FK → [count_item](#count_item).id · PROTECT|
|`adjustment_item_id`|uuid|ForeignKey|yes|NULL|FK → [adjustment_item](#adjustment_item).id · PROTECT|
|`reverses_id`|uuid|OneToOneField|yes|NULL|FK → [stock_move](#stock_move).id · PROTECT|

- **Unique beyond PK** · `command_id, effect` · `balance_id, bucket_version` · `reverses_id`
- **Row checks** · delta nonzero, after_qty nonnegative, bucket_version positive, exactly one source line.
- **Secondary indexes** · FK indexes · `balance_id, business_date, bucket_version` · `business_date, command_id`
- **Validation** · Match physical source, direction and identity. Never deduct estimates. Refunds link through credit line. No duplicate leg.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## valuation

**inventory** · Approved movement value or separate revaluation.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`move_id`|uuid|ForeignKey|no|none|FK → [stock_move](#stock_move).id · PROTECT|
|`command_id`|uuid|ForeignKey|no|none|FK → [command](#command).id · PROTECT|
|`effect`|integer|IntegerField|no|none|—|
|`method`|text|TextField|no|none|—|
|`value_delta`|bigint|BigIntegerField|no|none|—|
|`unit_cost`|numeric(24,8)|DecimalField(24,8)|yes|NULL|—|
|`basis`|jsonb|JSONField|no|none|—|
|`reversed_id`|uuid|OneToOneField|yes|NULL|FK → [valuation](#valuation).id · PROTECT|

- **Unique beyond PK** · `command_id, effect` · `reversed_id`
- **Row checks** · unit_cost absent or nonnegative.
- **Secondary indexes** · FK indexes · `move_id, created_at`
- **Validation** · Require approved method and inputs. Distinguish adjustments from initial movement value. Reconcile to stock control.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## account

**accounting** · Chart including bank, cash and controls.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`code`|text|TextField|no|none|—|
|`name`|text|TextField|no|none|—|
|`kind`|text|TextField|no|none|—|
|`parent_id`|uuid|ForeignKey|yes|NULL|FK → [account](#account).id · PROTECT|
|`active`|boolean|BooleanField|no|true|—|

- **Unique beyond PK** · `code`
- **Row checks** · kind asset, liability, equity, income or expense, parent distinct.
- **Secondary indexes** · FK indexes
- **Validation** · Prevent cycles. Freeze account nature after posting. Restrict control account access.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## period

**accounting** · Posting window inside a fiscal year.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`year_id`|uuid|ForeignKey|no|none|FK → [fiscal_year](#fiscal_year).id · PROTECT|
|`starts`|date|DateField|no|none|—|
|`ends`|date|DateField|no|none|—|
|`state`|text|TextField|no|none|—|
|`closed_by_id`|uuid|ForeignKey|yes|NULL|FK → [app_user](#app_user).id · PROTECT|
|`closed_at`|timestamptz|DateTimeField|yes|NULL|—|

- **Unique beyond PK** · `year_id, starts`
- **Row checks** · ends > starts, state open or closed, closed fields paired.
- **Secondary indexes** · FK indexes
- **Validation** · Half-open, no overlap, aligned with year. Reopening requires authority and audit.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## journal

**accounting** · Balanced posted journal.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`command_id`|uuid|ForeignKey|no|none|FK → [command](#command).id · PROTECT|
|`effect`|integer|IntegerField|no|none|—|
|`period_id`|uuid|ForeignKey|no|none|FK → [period](#period).id · PROTECT|
|`site_id`|uuid|ForeignKey|yes|NULL|FK → [site](#site).id · PROTECT|
|`business_date`|date|DateField|no|none|—|
|`currency`|text|TextField|no|INR|—|
|`reason`|text|TextField|no|none|—|
|`reverses_id`|uuid|OneToOneField|yes|NULL|FK → [journal](#journal).id · PROTECT|

- **Unique beyond PK** · `command_id, effect` · `reverses_id`
- **Row checks** · currency INR, reversal distinct.
- **Secondary indexes** · FK indexes · `period_id, business_date` · `site_id, business_date`
- **Validation** · Exactly one period, at least two lines, equal debit and credit. Reversal mirrors original. Central books need explicit authority.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## journal_line

**accounting** · One debit or credit.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`journal_id`|uuid|ForeignKey|no|none|FK → [journal](#journal).id · PROTECT|
|`line_no`|integer|IntegerField|no|none|—|
|`account_id`|uuid|ForeignKey|no|none|FK → [account](#account).id · PROTECT|
|`party_id`|uuid|ForeignKey|yes|NULL|FK → [party](#party).id · PROTECT|
|`document_id`|uuid|ForeignKey|yes|NULL|FK → [document](#document).id · PROTECT|
|`debit`|bigint|BigIntegerField|no|0|—|
|`credit`|bigint|BigIntegerField|no|0|—|
|`memo`|text|TextField|yes|NULL|—|

- **Unique beyond PK** · `journal_id, line_no`
- **Row checks** · positive line_no, exactly one side positive and other zero.
- **Secondary indexes** · FK indexes · `account_id, journal_id` · `party_id, document_id`
- **Validation** · No direct control postings without approved party, source and document tie. Posted lines immutable.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## cash_account

**accounting** · Bank or physical cash subledger identity.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`account_id`|uuid|OneToOneField|no|none|FK → [account](#account).id · PROTECT|
|`site_id`|uuid|ForeignKey|yes|NULL|FK → [site](#site).id · PROTECT|
|`kind`|text|TextField|no|none|—|
|`label`|text|TextField|no|none|—|
|`masked_reference`|text|TextField|yes|NULL|—|

- **Unique beyond PK** · `account_id`
- **Row checks** · kind cash or bank.
- **Secondary indexes** · FK indexes
- **Validation** · Keep bank details private. Reconcile to journal lines. Do not store card data.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## payment_method

**payments** · Permitted tender channel.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`code`|text|TextField|no|none|—|
|`name`|text|TextField|no|none|—|
|`requires_verification`|boolean|BooleanField|no|none|—|
|`active`|boolean|BooleanField|no|true|—|

- **Unique beyond PK** · `code`
- **Row checks** · common rules only.
- **Secondary indexes** · none
- **Validation** · Separate tender from credit terms and split mode. Provider secrets excluded.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## payment

**payments** · Single tender including money returned.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|input UUID|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`command_id`|uuid|ForeignKey|no|none|FK → [command](#command).id · PROTECT|
|`effect`|integer|IntegerField|no|none|—|
|`method_id`|uuid|ForeignKey|no|none|FK → [payment_method](#payment_method).id · PROTECT|
|`site_id`|uuid|ForeignKey|no|none|FK → [site](#site).id · PROTECT|
|`cash_account_id`|uuid|ForeignKey|no|none|FK → [cash_account](#cash_account).id · PROTECT|
|`party_id`|uuid|ForeignKey|yes|NULL|FK → [party](#party).id · PROTECT|
|`direction`|integer|IntegerField|no|none|—|
|`currency`|text|TextField|no|INR|—|
|`amount`|bigint|BigIntegerField|no|none|—|
|`external_ref`|text|TextField|yes|NULL|—|
|`paid_at`|timestamptz|DateTimeField|no|none|—|
|`business_date`|date|DateField|no|none|—|

- **Unique beyond PK** · `command_id, effect` · `method_id, external_ref`
- **Row checks** · direction -1 or 1, amount positive, currency INR.
- **Secondary indexes** · FK indexes · `site_id, business_date` · `party_id, business_date`
- **Validation** · ID is original tender UUID. Direction positive for cash in. Verify provider result before recognition when required.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## allocation

**payments** · Tender applied to a document.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`payment_id`|uuid|ForeignKey|no|none|FK → [payment](#payment).id · PROTECT|
|`document_id`|uuid|ForeignKey|no|none|FK → [document](#document).id · PROTECT|
|`amount`|bigint|BigIntegerField|no|none|—|

- **Unique beyond PK** · `payment_id, document_id`
- **Row checks** · amount positive.
- **Secondary indexes** · FK indexes · `document_id, payment_id`
- **Validation** · Same party, currency, direction and scope. Sum exactly to payment unless approved suspense. Lock documents.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## document_offset

**payments** · Apply credit against unpaid original.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`command_id`|uuid|ForeignKey|no|none|FK → [command](#command).id · PROTECT|
|`debit_doc_id`|uuid|ForeignKey|no|none|FK → [document](#document).id · PROTECT|
|`credit_doc_id`|uuid|ForeignKey|no|none|FK → [document](#document).id · PROTECT|
|`amount`|bigint|BigIntegerField|no|none|—|

- **Unique beyond PK** · `command_id, debit_doc_id, credit_doc_id`
- **Row checks** · amount positive and documents distinct.
- **Secondary indexes** · FK indexes · `debit_doc_id` · `credit_doc_id`
- **Validation** · Match opposite obligations, same party and currency. Cap each remaining amount. No cash leg.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## refund

**payments** · Actual return of money tied to original tender.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`payment_id`|uuid|OneToOneField|no|none|FK → [payment](#payment).id · PROTECT|
|`original_payment_id`|uuid|ForeignKey|no|none|FK → [payment](#payment).id · PROTECT|
|`return_id`|uuid|ForeignKey|no|none|FK → [goods_return](#goods_return).id · PROTECT|

- **Unique beyond PK** · `payment_id`
- **Row checks** · payments distinct.
- **Secondary indexes** · FK indexes · `original_payment_id, return_id`
- **Validation** · Refund tender reverses original flow. Check cumulative caps, allocation and side. Supplier refund is inbound.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## payment_verification

**payments** · Provider or manual decision evidence.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`command_id`|uuid|ForeignKey|no|none|FK → [command](#command).id · PROTECT|
|`payment_id`|uuid|ForeignKey|yes|NULL|FK → [payment](#payment).id · PROTECT|
|`tender_uuid`|uuid|UUIDField|no|none|—|
|`provider`|text|TextField|no|none|—|
|`event_ref`|text|TextField|no|none|—|
|`instrument_ref`|text|TextField|no|none|—|
|`beneficiary_ref`|text|TextField|no|none|—|
|`amount`|bigint|BigIntegerField|no|none|—|
|`currency`|text|TextField|no|INR|—|
|`state`|text|TextField|no|none|—|
|`observed_at`|timestamptz|DateTimeField|no|none|—|
|`evidence_ref`|text|TextField|yes|NULL|—|

- **Unique beyond PK** · `provider, event_ref`
- **Row checks** · amount positive, currency INR, state pending, verified, rejected or unknown.
- **Secondary indexes** · FK indexes · `tender_uuid, observed_at`
- **Validation** · Verify outside posting transaction. Match amount, beneficiary and instrument with trusted evidence. No raw provider secrets.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## cash_movement

**payments** · Drawer event or explicit outside cash.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`command_id`|uuid|ForeignKey|no|none|FK → [command](#command).id · PROTECT|
|`effect`|integer|IntegerField|no|none|—|
|`shift_id`|uuid|ForeignKey|yes|NULL|FK → [pos_shift](#pos_shift).id · PROTECT|
|`payment_id`|uuid|OneToOneField|yes|NULL|FK → [payment](#payment).id · PROTECT|
|`cash_account_id`|uuid|ForeignKey|no|none|FK → [cash_account](#cash_account).id · PROTECT|
|`direction`|integer|IntegerField|no|none|—|
|`amount`|bigint|BigIntegerField|no|none|—|
|`kind`|text|TextField|no|none|—|
|`reason`|text|TextField|no|none|—|

- **Unique beyond PK** · `command_id, effect` · `payment_id`
- **Row checks** · direction +/-1, amount positive, outside requires payment.
- **Secondary indexes** · FK indexes · `shift_id, created_at` · `cash_account_id, created_at`
- **Validation** · Payment events mirror amount and direction once. Manual event requires open shift. Outside excluded from drawer.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## department

**people** · Staff grouping.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`code`|text|TextField|no|none|—|
|`name`|text|TextField|no|none|—|
|`active`|boolean|BooleanField|no|true|—|

- **Unique beyond PK** · `code`
- **Row checks** · common rules only.
- **Secondary indexes** · none
- **Validation** · Preserve historic assignments after retirement.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## designation

**people** · Job title catalogue.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`code`|text|TextField|no|none|—|
|`name`|text|TextField|no|none|—|

- **Unique beyond PK** · `code`
- **Row checks** · common rules only.
- **Secondary indexes** · none
- **Validation** · Job title cannot confer permissions.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## employee

**people** · Personnel profile independent of login.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`user_id`|uuid|OneToOneField|yes|NULL|FK → [app_user](#app_user).id · PROTECT|
|`number`|text|TextField|no|none|—|
|`name`|text|TextField|no|none|—|
|`phone`|text|TextField|yes|NULL|—|
|`email`|text|TextField|yes|NULL|—|
|`active`|boolean|BooleanField|no|true|—|

- **Unique beyond PK** · `user_id` · `number`
- **Row checks** · common rules only.
- **Secondary indexes** · FK indexes · `name`
- **Validation** · Restrict personal fields. Employee number stable through reassignment.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## employment

**people** · Dated employment and branch assignment.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`employee_id`|uuid|ForeignKey|no|none|FK → [employee](#employee).id · PROTECT|
|`branch_id`|uuid|ForeignKey|no|none|FK → [branch](#branch).id · PROTECT|
|`department_id`|uuid|ForeignKey|no|none|FK → [department](#department).id · PROTECT|
|`designation_id`|uuid|ForeignKey|no|none|FK → [designation](#designation).id · PROTECT|
|`starts`|date|DateField|no|none|—|
|`ends`|date|DateField|yes|NULL|—|
|`salary`|bigint|BigIntegerField|yes|NULL|—|
|`pay_basis`|text|TextField|yes|NULL|—|

- **Unique beyond PK** · `employee_id, starts`
- **Row checks** · ends absent or > starts, salary and basis both null or both supplied with salary nonnegative.
- **Secondary indexes** · FK indexes · `branch_id, starts`
- **Validation** · Non-overlapping primary assignment. Separate HR compensation permission and approved retention before storing optional salary. No payroll calculation.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## work_shift

**people** · Scheduled work interval.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`employee_id`|uuid|ForeignKey|no|none|FK → [employee](#employee).id · PROTECT|
|`site_id`|uuid|ForeignKey|no|none|FK → [site](#site).id · PROTECT|
|`starts`|timestamptz|DateTimeField|no|none|—|
|`ends`|timestamptz|DateTimeField|no|none|—|
|`business_date`|date|DateField|no|none|—|

- **Unique beyond PK** · `employee_id, starts`
- **Row checks** · ends > starts.
- **Secondary indexes** · FK indexes · `site_id, business_date`
- **Validation** · Validate overnight assignment, breaks and non-overlap per approved policy.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## device

**devices** · Physical peripheral or biometric reader.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`site_id`|uuid|ForeignKey|no|none|FK → [site](#site).id · PROTECT|
|`serial`|text|TextField|no|none|—|
|`kind`|text|TextField|no|none|—|
|`name`|text|TextField|no|none|—|
|`active`|boolean|BooleanField|no|true|—|

- **Unique beyond PK** · `serial`
- **Row checks** · kind biometric, scanner, scale, thermal, office_printer, label_printer, display or drawer.
- **Secondary indexes** · FK indexes · `site_id, kind`
- **Validation** · Normalize serial. Authorize enrollment at this site. Never capture biometric templates.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## device_config

**devices** · Terminal to device pairing and options.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`device_id`|uuid|ForeignKey|no|none|FK → [device](#device).id · PROTECT|
|`terminal_id`|uuid|ForeignKey|no|none|FK → [terminal](#terminal).id · PROTECT|
|`purpose`|text|TextField|no|none|—|
|`options`|jsonb|JSONField|no|none|—|
|`enabled`|boolean|BooleanField|no|true|—|

- **Unique beyond PK** · `device_id, terminal_id, purpose`
- **Row checks** · common rules only.
- **Secondary indexes** · FK indexes · `terminal_id, purpose`
- **Validation** · Validate local bridge pairing, allowed actions, paper, scanner suffix, protocol and device scope. No credentials.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## employee_device

**devices** · Effective attendance identity mapping.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`device_id`|uuid|ForeignKey|no|none|FK → [device](#device).id · PROTECT|
|`employee_id`|uuid|ForeignKey|no|none|FK → [employee](#employee).id · PROTECT|
|`code`|text|TextField|no|none|—|
|`starts`|timestamptz|DateTimeField|no|none|—|
|`ends`|timestamptz|DateTimeField|yes|NULL|—|

- **Unique beyond PK** · `device_id, code, starts`
- **Row checks** · ends absent or > starts.
- **Secondary indexes** · FK indexes · `employee_id, device_id`
- **Validation** · No concurrent overlapping mappings by device and code or employee. Preserve historical resolution.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.

## punch

**attendance** · Deduplicated check-in or check-out event.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`command_id`|uuid|OneToOneField|no|none|FK → [command](#command).id · PROTECT|
|`employee_id`|uuid|ForeignKey|no|none|FK → [employee](#employee).id · PROTECT|
|`site_id`|uuid|ForeignKey|no|none|FK → [site](#site).id · PROTECT|
|`mapping_id`|uuid|ForeignKey|yes|NULL|FK → [employee_device](#employee_device).id · PROTECT|
|`source`|text|TextField|no|none|—|
|`event_key`|text|TextField|no|none|—|
|`occurred_at`|timestamptz|DateTimeField|no|none|—|
|`kind`|text|TextField|no|none|—|
|`corrected_id`|uuid|ForeignKey|yes|NULL|FK → [punch](#punch).id · PROTECT|

- **Unique beyond PK** · `source, event_key` · `command_id`
- **Row checks** · kind in or out, corrected distinct.
- **Secondary indexes** · FK indexes · `employee_id, occurred_at` · `site_id, occurred_at`
- **Validation** · Namespace key by device or trusted manual authority. Validate event time against mapping. No biometric material.
- **Audit E** · Append only. Audit source, actor and outcome. Correct with a linked event. No routine update or delete.

## workday

**attendance** · Rebuildable daily attendance summary.

|Column|PostgreSQL|Django|Null|Default|Key and target|
|---|---|---|---|---|---|
|`id`|uuid|UUIDField|no|UUIDv4|PK|
|`created_at`|timestamptz|DateTimeField|no|now|—|
|`version`|bigint|BigIntegerField|no|1|—|
|`updated_at`|timestamptz|DateTimeField|no|now|—|
|`employee_id`|uuid|ForeignKey|no|none|FK → [employee](#employee).id · PROTECT|
|`business_date`|date|DateField|no|none|—|
|`shift_id`|uuid|ForeignKey|yes|NULL|FK → [work_shift](#work_shift).id · PROTECT|
|`start_at`|timestamptz|DateTimeField|yes|NULL|—|
|`end_at`|timestamptz|DateTimeField|yes|NULL|—|
|`worked_seconds`|bigint|BigIntegerField|yes|NULL|—|
|`status`|text|TextField|no|none|—|
|`last_command_id`|uuid|ForeignKey|no|none|FK → [command](#command).id · PROTECT|

- **Unique beyond PK** · `employee_id, business_date`
- **Row checks** · worked_seconds absent or nonnegative, end requires earlier start.
- **Secondary indexes** · FK indexes · `business_date, status`
- **Validation** · Compute from punches under approved pairing policy. Flag missing punches and late arrivals for review.
- **Audit M** · Versioned. Record actor, scope, reason and changed keys. Retire or close instead of removing referenced history.
