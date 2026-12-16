import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { recordActivity } from '../support/activity.js';

const UserSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: [true, 'Please provide a name'],
            trim: true,
            maxlength: [50, 'Name cannot be more than 50 characters']
        },
        email: {
            type: String,
            required: [true, 'Please provide an email'],
            unique: true,
            lowercase: true,
            match: [
                /^\w+([\.-]?\w+)*@\w+([\.-]?\w+)*(\.\w{2,3})+$/,
                'Please provide a valid email'
            ]
        },
        password: {
            type: String,
            required: [true, 'Please provide a password'],
            minlength: 6,
            select: false
        },
        // FIXED: Added all valid role values including lowercase 'user'
        role: {
            type: String,
            enum: ['user', 'User', 'student', 'instructor', 'admin'],
            default: 'User'
        },
        avatar: {
            type: String,
            default: null
        },
        bio: {
            type: String,
            default: ''
        },
        phoneNumber: {
            type: String,
            default: null
        },
        address: {
            type: String,
            default: null
        },
        city: {
            type: String,
            default: null
        },
        state: {
            type: String,
            default: null
        },
        zipCode: {
            type: String,
            default: null
        },
        country: {
            type: String,
            default: null
        },
        socialLinks: {
            linkedin: { type: String, default: null },
            twitter: { type: String, default: null },
            github: { type: String, default: null },
            portfolio: { type: String, default: null }
        },
        preferences: {
            emailNotifications: { type: Boolean, default: true },
            smsNotifications: { type: Boolean, default: false },
            marketingEmails: { type: Boolean, default: false }
        },
        enrolledCourses: [
            {
                courseId: mongoose.Schema.Types.ObjectId,
                enrolledAt: { type: Date, default: Date.now },
                progressPercentage: { type: Number, default: 0 },
                completedLessons: [mongoose.Schema.Types.ObjectId],
                certificateEarned: Boolean
            }
        ],
        createdCourses: [mongoose.Schema.Types.ObjectId],
        hasAllCoursesAccess: { type: Boolean, default: false },
        stats: {
            coursesCompleted: { type: Number, default: 0 },
            certificatesEarned: { type: Number, default: 0 },
            averageScore: { type: Number, default: 0 }
        },
        stripe_customer_id: String,
        // Guest checkout: created automatically when someone pays without registering first.
        // Has a random unusable password until they complete account setup (name + real password),
        // at which point isGuest flips to false. Certificates are withheld while isGuest is true,
        // since the certificate carries the account's name.
        isGuest: { type: Boolean, default: false },
        isVerified: { type: Boolean, default: false },
        // Set only when the person has actually proved they own the address (isVerified is
        // also set automatically at sign-up and sign-in, so it cannot be used for that).
        emailVerifiedAt: { type: Date },
        verificationToken: String,
        resetPasswordToken: String,
        resetPasswordExpire: Date,
        lastLogin: Date,
        lastLoginAt: Date,
        loginAttempts: { type: Number, default: 0 },
        lockUntil: Date,
        isActive: { type: Boolean, default: true },
        isDeleted: { type: Boolean, default: false },
        deletedAt: { type: Date, default: null }
    },
    { timestamps: true }
);

// ============ MIDDLEWARE: Hash Password ============
UserSchema.pre('save', async function (next) {
    if (!this.isModified('password')) return next();

    try {
        const salt = await bcrypt.genSalt(10);
        this.password = await bcrypt.hash(this.password, salt);
        next();
    } catch (error) {
        next(error);
    }
});

// Record every new account in the activity history, however it was created.
UserSchema.pre('save', function (next) {
    this.$locals.isNewAccount = this.isNew;
    next();
});
UserSchema.post('save', async function (user) {
    if (!user.$locals.isNewAccount) return;
    user.$locals.isNewAccount = false;
    await recordActivity(user._id, 'signup', user.isGuest ? 'Guest account created at checkout' : 'Signed up', { area: 'Account', outcome: 'success' });
});

// ============ METHOD: Compare Password ============
UserSchema.methods.comparePassword = async function (enteredPassword) {
    return await bcrypt.compare(enteredPassword, this.password);
};

// ============ METHOD: Get Public Profile ============
UserSchema.methods.getPublicProfile = function () {
    return {
        _id: this._id,
        name: this.name,
        email: this.email,
        role: this.role,
        avatar: this.avatar,
        bio: this.bio,
        phoneNumber: this.phoneNumber,
        address: this.address,
        city: this.city,
        state: this.state,
        zipCode: this.zipCode,
        country: this.country,
        socialLinks: this.socialLinks,
        preferences: this.preferences,
        enrolledCourses: this.enrolledCourses,
        hasAllCoursesAccess: this.hasAllCoursesAccess,
        stats: this.stats,
        isGuest: this.isGuest,
        isVerified: this.isVerified,
        lastLogin: this.lastLogin,
        lastLoginAt: this.lastLoginAt,
        createdAt: this.createdAt,
        updatedAt: this.updatedAt
    };
};

// ============ METHOD: Check Enrollment ============
UserSchema.methods.isEnrolledInCourse = function (courseId) {
    if (this.hasAllCoursesAccess) return true;
    return this.enrolledCourses.some(
        (enrollment) => enrollment.courseId && enrollment.courseId.toString() === courseId.toString()
    );
};

// ============ METHOD: Enroll in Course ============
UserSchema.methods.enrollInCourse = function (courseId) {
    if (!this.isEnrolledInCourse(courseId)) {
        this.enrolledCourses.push({
            courseId,
            enrolledAt: new Date(),
            progressPercentage: 0
        });
    }
};

// ============ METHOD: Get Verification Token ============
UserSchema.methods.getVerificationToken = function () {
    const token = crypto.randomBytes(20).toString('hex');
    this.verificationToken = token;
    return token;
};

// ============ METHOD: Get Reset Password Token ============
UserSchema.methods.getResetPasswordToken = function () {
    const resetToken = crypto.randomBytes(20).toString('hex');
    this.resetPasswordToken = crypto.createHash('sha256').update(resetToken).digest('hex');
    this.resetPasswordExpire = Date.now() + 10 * 60 * 1000; // 10 minutes
    return resetToken;
};



export default mongoose.model('User', UserSchema);
