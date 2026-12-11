
import React, { useEffect, useState } from "react";

function Login({
  onLogin,
  onRegister,
  loading = false,
  error = "",
  registerLoading = false,
  registerError = "",
  registerSuccess = "",
}) {
  const [isRegister, setIsRegister] = useState(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [validationError, setValidationError] = useState("");

  // Switch to login after successful registration
  useEffect(() => {
    if (registerSuccess) {
      setIsRegister(false);
      setPassword("");
      setConfirmPassword("");
      setValidationError("");
    }
  }, [registerSuccess]);

  const handleSubmit = (e) => {
    e.preventDefault();
    setValidationError("");

    const cleanEmail = email.trim().toLowerCase();

    if (isRegister) {
      if (!name.trim() || !cleanEmail || !password || !confirmPassword) {
        setValidationError("Please fill in all fields.");
        return;
      }

      if (name.trim().length < 2) {
        setValidationError("Name must contain at least 2 characters.");
        return;
      }

      if (password.length < 8) {
        setValidationError("Password must be at least 8 characters.");
        return;
      }

      if (password !== confirmPassword) {
        setValidationError("Passwords do not match.");
        return;
      }

      onRegister({
        name: name.trim(),
        email: cleanEmail,
        password,
      });
    } else {
      if (!cleanEmail || !password) {
        setValidationError("Please enter your email and password.");
        return;
      }

      onLogin({
        email: cleanEmail,
        password,
      });
    }
  };

  const switchMode = () => {
    setIsRegister(!isRegister);
    setName("");
    setEmail("");
    setPassword("");
    setConfirmPassword("");
    setValidationError("");
  };

  return (
    <div className="login-page">
      <div className="login-card">

        {/* Brand */}
        <div className="login-brand">
          <div>
            <h2>Eko</h2>
            <span>Partner Support Portal</span>
          </div>
        </div>

        {/* Heading */}
        <div className="login-heading">
          <h1>{isRegister ? "Create Account" : "Welcome Back"}</h1>

          <p>
            {isRegister
              ? "Register to access your partner account."
              : "Sign in to manage your partner business."}
          </p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="login-form">

          {/* Name - Registration only */}
          {isRegister && (
            <div className="form-group">
              <label>Full Name</label>
              <input
                type="text"
                placeholder="Enter your full name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                minLength={2}
                maxLength={100}
                required
              />
            </div>
          )}

          {/* Email */}
          <div className="form-group">
            <label>Email Address</label>
            <input
              type="email"
              placeholder="Enter your email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          {/* Password */}
          <div className="form-group">
            <label>Password</label>
            <input
              type="password"
              placeholder={
                isRegister
                  ? "Create a password (min. 8 characters)"
                  : "Enter your password"
              }
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={isRegister ? 8 : undefined}
              required
            />
          </div>

          {/* Confirm Password - Registration only */}
          {isRegister && (
            <div className="form-group">
              <label>Confirm Password</label>
              <input
                type="password"
                placeholder="Re-enter your password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
            </div>
          )}

          {/* Error Messages */}
          {validationError && (
            <div className="login-error">{validationError}</div>
          )}

          {!isRegister && error && (
            <div className="login-error">{error}</div>
          )}

          {isRegister && registerError && (
            <div className="login-error">{registerError}</div>
          )}

          {/* Registration Success */}
          {!isRegister && registerSuccess && (
            <div className="login-success">{registerSuccess}</div>
          )}

          {/* Submit Button */}
          <button
            type="submit"
            disabled={isRegister ? registerLoading : loading}
            className="login-button"
          >
            {isRegister
              ? registerLoading
                ? "Creating Account..."
                : "Create Account →"
              : loading
                ? "Signing in..."
                : "Sign In →"}
          </button>
        </form>

        {/* Switch Login / Register */}
        <div className="login-switch">
          {isRegister ? (
            <p>
              Already have an account?{" "}
              <button type="button" onClick={switchMode}>
                Sign In
              </button>
            </p>
          ) : (
            <p>
              Don't have an account?{" "}
              <button type="button" onClick={switchMode}>
                Create Account
              </button>
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="login-footer">
          Secure Partner Access · Eko
        </div>

      </div>
    </div>
  );
}

export default Login;
