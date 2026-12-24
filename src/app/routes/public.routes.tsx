import { CallbackPage } from "@/pages/auth/callback-page";
import { ForgotPasswordPage } from "@/pages/auth/forgot-password-page";
import { LoginPage } from "@/pages/auth/login-page";
import { ResetPasswordPage } from "@/pages/auth/reset-password-page";
import { SignupPage } from "@/pages/auth/signup-page";
import { HomePage } from "@/pages/public/home-page";
import type { RouteObject } from "react-router-dom";

export const publicRoutes: RouteObject[] = [
{ path: "/", element: <HomePage /> },
{ path: "/login", element: <LoginPage /> },
{ path: "/signup", element: <SignupPage /> },
{ path: "/forgot-password", element: <ForgotPasswordPage /> },
{ path: "/reset-password", element: <ResetPasswordPage /> },
{ path: "/auth/callback", element: <CallbackPage /> }
];
