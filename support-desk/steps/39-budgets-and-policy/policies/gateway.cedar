// Velo's rules for models. What isn't permitted here is denied: an alias nobody permitted,
// a model asked for by name (ai.pin-model), a request a permit doesn't allow.

// Replies and conversations: tools allowed (the assistants use them), answers of a reasonable length.
@id("smart")
@constraint_maxOutputTokens("500")
permit (principal, action == Gateway::Action::"ai.chat", resource == Gateway::ModelAlias::"smart");

@id("mini")
@constraint_maxOutputTokens("500")
permit (principal, action == Gateway::Action::"ai.chat", resource == Gateway::ModelAlias::"mini");

// Triage, checks and judges of one reply: short, structured answers, never tools.
@id("fast")
@constraint_maxOutputTokens("300")
@constraint_allowTools("false")
permit (principal, action == Gateway::Action::"ai.chat", resource == Gateway::ModelAlias::"fast");

// The judge thinks, but not for long, and nobody sees what it thought.
@id("reasoning")
@constraint_maxReasoningEffort("low")
@constraint_allowedReasoningOutputs("[\"hidden\"]")
@constraint_allowTools("false")
permit (principal, action == Gateway::Action::"ai.chat", resource == Gateway::ModelAlias::"reasoning");

@id("vectors")
permit (principal, action == Gateway::Action::"ai.embed", resource == Gateway::ModelAlias::"vectors");

@id("ranking")
permit (principal, action == Gateway::Action::"ai.rerank", resource == Gateway::ModelAlias::"ranking");
