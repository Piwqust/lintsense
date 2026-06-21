// The single V3 route from untrusted model text to a validated DesignSystem.
// All V3 code imports the parser through here, so the trust boundary has exactly
// one door. The implementation is the shared strict validator; a model reply is
// never trusted blind. (If parsing later needs V3-only rules, extend them here.)

export { parseSystem, type ParseResult } from '../../core/prompt'
