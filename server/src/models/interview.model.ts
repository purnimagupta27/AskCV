import mongoose from 'mongoose';

const technicalQuestionSchema = new mongoose.Schema({
    question: {
        type: String,
        required: [true, 'Question is required']
    },
    intention: {
        type: String,
        required: [true, 'Intention is required']
    },
    answer: {
        type: String,
        required: [true, 'Answer is required']
    }
}, {_id: false});


const behavioralQuestionSchema = new mongoose.Schema({
    question: {
        type: String,
        required: [true, 'Question is required']
    },
    intention: {
        type: String,
        required: [true, 'Intention is required']
    },
    answer: {
        type: String,
        required: [true, 'Answer is required']
    }
}, {_id: false});


const skillGapSchema = new mongoose.Schema({
    priority: { type: String, enum: ['required', 'role', 'preferred'] },
    target: { type: String, enum: ['listed', 'applied', 'advanced'] },
    level: { type: String, enum: ['unverified', 'related', 'listed', 'applied', 'advanced'] },
    jobQuote: String,
    context: String,
    evidence: String,
    source: { type: String, enum: ['resume', 'none'] },
    reason: String,
    action: String,
    skill: {
        type: String,
        required: [true, 'Skill is required']
    },
    severity: {
        type: String,
        enum: ['low', 'medium', 'high'],
        required: [true, 'Severity is required']
    }
}, {_id: false});


const preparationPlanSchema = new mongoose.Schema({
    day: {
        type: Number,
        required: [true, 'Day is required']
    },
    focus: {
        type: String,
        required: [true, 'Focus is required']
    },
    tasks: {
        type: [String],
        required: [true, 'Tasks are required']
    }
}, {_id: false});


const interviewReportSchema = new mongoose.Schema({
    title: { type: String, trim: true, maxlength: 100 },
    targetRole: { type: String, trim: true, maxlength: 100 },
    isSaved: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now, immutable: true },
    savedAt: Date,
    skillAnalysis: { type: String, enum: ['complete', 'partial', 'unavailable', 'unspecified'] },
    projects: [{
        _id: false,
        name: { type: String, required: true },
        skillGaps: [skillGapSchema],
    }],
    jobDescription: {
        type: String,
        required: [true, 'Job description is required']
    },
    resume: {
        type: String,
    },
    matchScore: {
        type: Number,
        min: 0,
        max: 100,
    },
    technicalQuestions: {
        type: [technicalQuestionSchema],
    },
    behavioralQuestions: {
        type: [behavioralQuestionSchema],
    },
    skillGaps: {
        type: [skillGapSchema],
    },
    preparationPlans: {
        type: [preparationPlanSchema],
    },
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: [true, 'User ID is required']
    }
});

interviewReportSchema.index({ userId: 1, isSaved: 1, _id: -1 });
export const InterviewReport = mongoose.model('InterviewReport', interviewReportSchema);
