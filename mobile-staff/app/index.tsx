import React from "react";
import { Redirect } from "expo-router";
import { useAuth } from "@/src/context/AuthContext";

export default function IndexScreen() {
  const { staff } = useAuth();
  return <Redirect href={staff ? "/(tabs)/trips" : "/login"} />;
}
