# Decision Log — V3 AI-native

The pre-V3 decision history is preserved in
[`../archive/v3-pre-rebuild/project/decision-log.md`](../archive/v3-pre-rebuild/project/decision-log.md).
Record durable decisions for the active product here.

| Date | Decision | Reason | Human involved | Follow-up |
| --- | --- | --- | --- | --- |
| 2026-06-21 | Replace the manager/System Studio direction with a V3 AI-native four-phase flow. | The product now optimizes for one finished AI-produced design system rather than ongoing system management. | Yes — explicit request. | Execute `docs/project/ai-native-rebuild-plan.md`; do not use archived manager documents as active requirements. |
| 2026-06-21 | Make Cerebras the required live API path for V3; keep copy-paste as the no-key path. | Cerebras is the minimum hosted-provider commitment. Other providers are optional only when they meet the same safety, privacy, transport, parser, and test contract. | Yes — explicit requirement. | Implement and test the Cerebras relay adapter before enabling optional providers. |
| 2026-06-21 | Archive V2.5 manager plans, feature specifications, follow-ups, and walkthroughs. | They contradict the V3 product shape and would otherwise steer implementation back toward the manager workflow. | Yes — explicit request. | Preserve archives for history only; active planning lives in `docs/project/`. |
