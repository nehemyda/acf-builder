"use client";

import { useEffect } from "react";
// Shared with the WordPress theme (packages/sections/assets/motion.js).
import { HEAD_SNIPPET, initMotion } from "@acfb/sections/motion";

/** Starts the site's scroll motion (same runtime as the WordPress theme). */
export function MotionRuntime() {
  useEffect(() => {
    initMotion();
  }, []);
  return <script dangerouslySetInnerHTML={{ __html: HEAD_SNIPPET }} />;
}
