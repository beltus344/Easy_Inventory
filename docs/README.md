# Shared project documentation

Start with the [project guide](../README.md) to run the application. The documents here describe repository boundaries and integration decisions. The frontend keeps its own historical evidence and implementation references.

|Question|Shared guide|Existing frontend reference|
|---|---|---|
|What changed in Phase 13?|[Architecture report](phase-13/ARCHITECTURE_REPORT.md) and [readiness](phase-13/IMPLEMENTATION_READINESS.md)|[Original requirements compared with current evidence](phase-13/REQUIREMENTS_RECONCILIATION.md)|
|What needs approval?|[Decision register](architecture/ARCHITECTURE_DECISIONS.md) and [open issues](phase-13/OPEN_DECISIONS.md)|[Existing frontend limits](../frontend/docs/phase-12/REMAINING_LIMITATIONS.md)|
|How will records relate?|[Dictionary](database/DATA_DICTIONARY.md) and [ER diagrams](database/erd/README.md)|[Operation mapping](api/API_DATABASE_MAPPING.md)|
|Where does code belong?|[Architecture and source map](architecture/README.md)|[Architecture](../frontend/docs/ARCHITECTURE.md)|
|How will devices connect?|[Hardware bridge proposal](architecture/HARDWARE_BRIDGE.md)|[Current simulators](../frontend/src/hardware/simulators/devices.ts)|
|What will run on Coolify?|[Build boundaries and routing](architecture/DEPLOYMENT.md)|[Static hosting example](../frontend/docs/DEPLOYMENT.md)|
|Who owns data offline and online?|[Database responsibilities](database/README.md)|[Offline design](../frontend/docs/OFFLINE_ARCHITECTURE.md) and [recovery](../frontend/docs/DATA_RECOVERY.md)|
|Which endpoints exist in the demo?|[API transition](api/README.md)|[Current and proposed contracts](../frontend/docs/API_CONTRACTS.md)|
|How should a backend be organized?|[Modular monolith handoff](backend-handoff/README.md)|[Integration readiness](../frontend/docs/phase-11/BACKEND_INTEGRATION_READINESS.md)|
|What was verified locally?|[Phase 12 acceptance](../frontend/docs/phase-12/FRONTEND_ACCEPTANCE_REPORT.md)|[Phase 11 regressions](../frontend/docs/phase-11/REGRESSION_TEST_REPORT.md)|

The [approved Phase 12 brief](architecture/PHASE_12_MASTER_PROMPT.md), [requirement matrix](../frontend/docs/phase-12/REQUIREMENT_TRACEABILITY_MATRIX.md), [test results](../frontend/docs/phase-12/FINAL_TEST_REPORT.md) and [integration plan](backend-handoff/INTEGRATION_PLAN.md) describe the current boundary. Preserve the [repository preparation review](backend-handoff/FRONTEND_ACCEPTANCE.md) as a historical baseline.

For earlier project history, see [implementation progress](../frontend/docs/IMPLEMENTATION_PROGRESS.md), the [original audit](../frontend/docs/audit/PROJECT_STATUS_REPORT.md) and the [Phase 11 report](../frontend/docs/phase-11/CHANGE_REPORT.md). Statements about Git availability in those reports refer to their original snapshots.
