const mongoose = require('mongoose')
const validator = require('validator')
const jwt = require('jsonwebtoken')
const JWTKEY = process.env.JWTKEY
const { nameStarts } = require("../utils/nameSearchHelper")
const { SAFE_DATA, AGE_MIN, AGE_MAX, LOGIN_LIFE_SECONDS, NAME_COLLATION } = require("../utils/constant")

const userSchema = new mongoose.Schema({
    firstName: { type: String, trim: true, required: true },
    lastName: { type: String, trim: true, required: true },
    fullName: { type: String, trim: true, index: true }, // For Indexing. Set on save from first and last name.
    nameStarts: { type: [String], select: false }, // For the name search. Set on save from fullName.
    email: {
        type: String, unique: true, required: true, lowercase: true, trim: true,
        // Custom Validation
        validate(value) {
            if (!validator.isEmail(value)) {
                throw new Error(`Invalid Email ${value}!`)
            }
        }
    },
    password: {
        type: String, required: true, minlength: 8,
        // Custom Validation
        validate(value) {
            const options = { minLength: 8, minLowercase: 1, minUppercase: 1, minNumbers: 1, minSymbols: 1 }
            if (!validator.isStrongPassword(value, options)) {
                throw new Error(`Password must be 8+ characters long with uppercase, lowercase, number, and symbol`)
            }
        }
    },
    about: { type: String, maxlength: 60, trim: true },
    description: { type: String, maxlength: 200, trim: true },
    age: { type: Number, min: AGE_MIN, max: AGE_MAX },
    gender: {
        type: String, lowercase: true, enum: {
            values: ["male", "female", "other"],
            message: `Invalid gender: {VALUE}`
        }
    },
    lastSeen: { type: Date },
    pfp: { type: String, trim: true },
    notificationToasts: { type: Boolean, default: true } // Owner's setting. Not in SAFE_DATA, so others never get it.
}, {
    timestamps: true
})

// People lists: name order, then _id
userSchema.index({ fullName: 1, _id: 1 }, { collation: NAME_COLLATION })
userSchema.index({ nameStarts: 1 }) // Name search

// This function executes before model.save()
userSchema.pre("validate", function () {
    const first = this.firstName ? this.firstName.trim() : ''
    const last = this.lastName ? this.lastName.trim() : ''
    this.fullName = `${first} ${last}`.trim()
    this.nameStarts = nameStarts(this.fullName)
})

// Arrow function will not work here because arrow function don't have 'this' binding
userSchema.methods.getJWT = function () {
    const userObj = this
    const token = jwt.sign({ _id: userObj._id }, JWTKEY, { expiresIn: LOGIN_LIFE_SECONDS });
    return token
}

userSchema.methods.filterSafeData = function () {
    const userObj = this
    return Object.fromEntries(Object.entries(userObj.toJSON()).filter(([key]) => SAFE_DATA.includes(key)))
}

// The safe profile plus the settings. Only for answers that go to this user.
userSchema.methods.filterOwnData = function () {
    return { ...this.filterSafeData(), notificationToasts: this.notificationToasts }
}

// The user's own data, plus the changed fields taken from it.
userSchema.methods.filterUpdates = function (updates) {
    const data = this.filterOwnData()
    const updatedFields = Object.fromEntries(Object.keys(updates).map(field => [field, data[field] ?? null]))
    if (updates.firstName !== undefined || updates.lastName !== undefined) {
        updatedFields.fullName = data.fullName // A first or last name change also includes fullName.
    }
    return { data, updatedFields }
}

const User = mongoose.model('User', userSchema)
module.exports = { User }