#include <jni.h>
#include <node.h>
#include <android/log.h>
#include <unistd.h>
#include <cstring>
#include <cstdlib>
#include <string>
#include <pthread.h>

#define LOG_TAG "EFMD-NODE"

static int out_pipe[2];
static int err_pipe[2];

static void *log_stdout(void *) {
  char buf[2048];
  ssize_t n;
  while ((n = read(out_pipe[0], buf, sizeof(buf) - 1)) > 0) {
    if (buf[n - 1] == '\n') --n;
    buf[n] = 0;
    __android_log_write(ANDROID_LOG_INFO, LOG_TAG, buf);
  }
  return nullptr;
}

static void *log_stderr(void *) {
  char buf[2048];
  ssize_t n;
  while ((n = read(err_pipe[0], buf, sizeof(buf) - 1)) > 0) {
    if (buf[n - 1] == '\n') --n;
    buf[n] = 0;
    __android_log_write(ANDROID_LOG_ERROR, LOG_TAG, buf);
  }
  return nullptr;
}

static void redirect_output() {
  setvbuf(stdout, nullptr, _IONBF, 0);
  setvbuf(stderr, nullptr, _IONBF, 0);
  pipe(out_pipe);
  pipe(err_pipe);
  dup2(out_pipe[1], STDOUT_FILENO);
  dup2(err_pipe[1], STDERR_FILENO);
  pthread_t t1, t2;
  pthread_create(&t1, nullptr, log_stdout, nullptr);
  pthread_create(&t2, nullptr, log_stderr, nullptr);
  pthread_detach(t1);
  pthread_detach(t2);
}

extern "C" JNIEXPORT jint JNICALL
Java_com_efmd_server_NodeRunner_startNode(JNIEnv *env, jclass, jstring projectDir, jstring script) {
  const char *dir = env->GetStringUTFChars(projectDir, nullptr);
  const char *js = env->GetStringUTFChars(script, nullptr);
  if (chdir(dir) != 0) {
    __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, "chdir failed: %s", dir);
    env->ReleaseStringUTFChars(projectDir, dir);
    env->ReleaseStringUTFChars(script, js);
    return -1;
  }
  redirect_output();
  char *argv[] = {const_cast<char *>("node"), const_cast<char *>(js), nullptr};
  __android_log_print(ANDROID_LOG_INFO, LOG_TAG, "starting %s/%s", dir, js);
  int code = node::Start(2, argv);
  __android_log_print(ANDROID_LOG_INFO, LOG_TAG, "node exited: %d", code);
  env->ReleaseStringUTFChars(projectDir, dir);
  env->ReleaseStringUTFChars(script, js);
  return code;
}

extern "C" JNIEXPORT jstring JNICALL
Java_com_efmd_server_NodeRunner_nodeVersion(JNIEnv *env, jclass) {
  return env->NewStringUTF(NODE_VERSION_STRING);
}
