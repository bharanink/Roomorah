/// <reference types="expo/types" />

declare const process: {
  env: {
    EXPO_PUBLIC_API_BASE_URL?: string;
    EXPO_PUBLIC_APP_ENV?: string;
    [key: string]: string | undefined;
  };
};
