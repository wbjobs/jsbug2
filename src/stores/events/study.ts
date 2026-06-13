import { isInCurrentWeek, sleep } from "@/utils/base";
import { gameLogger } from "@/utils/logger";
import { findAnswer } from "@/utils/studyQuestionsFromJSON";
import type { EVM, XyzwSession } from ".";

export const StudyPlugin = ({
  onSome,
  $emit
}: EVM) => {
  onSome(['study', 'studyresp', 'study_startgame', 'study_startgameresp'], async (data: XyzwSession) => {
    gameLogger.verbose(`收到学习答题事件: ${data.tokenId}`, data);
    const { body, gameData, client } = data;
    if (!body) {
      return;
    }

    gameLogger.info('开始处理学习答题响应')
    // 获取题目列表和学习ID
    const questionList = body.questionList
    const studyId = body.role?.study?.id

    if (!questionList || !Array.isArray(questionList)) {
      gameLogger.error('未找到题目列表')
      return
    }

    if (!studyId) {
      gameLogger.error('未找到学习ID')
      return
    }
    gameLogger.info(`找到 ${questionList.length} 道题目，学习ID: ${studyId}`)
    // 更新答题状态
    gameData.value.studyStatus = {
      isAnswering: true,
      questionCount: questionList.length,
      answeredCount: 0,
      status: 'answering',
      timestamp: Date.now()
    }
    try {
      // 遍历题目并回答
      for (let i = 0; i < questionList.length; i++) {
        const question = questionList[i]
        const questionText = question.question
        const questionId = question.id

        gameLogger.debug(`题目 ${i + 1}: ${questionText.substring(0, 20)}...`)

        // 查找答案（异步）
        let answer = await findAnswer(questionText)

        if (answer === null) {
          answer = 1
          gameLogger.verbose(`未找到匹配答案，使用默认答案: ${answer}`)
        } else {
          gameLogger.debug(`找到答案: ${answer}`)
        }

        // 发送答案
        try {
          client?.send('study_answer', {
            id: studyId,
            option: [answer],
            questionId: [questionId]
          })
          gameLogger.verbose(`已提交题目 ${i + 1} 的答案: ${answer}`)
        } catch (error) {
          gameLogger.error(`提交答案失败 (题目 ${i + 1}):`, error)
        }

        // 更新已回答题目数量
        gameData.value.studyStatus.answeredCount = i + 1

        // 添加短暂延迟，避免请求过快
        if (i < questionList.length - 1) {
          await sleep(300)
        }
      }
      // 延迟1500ms后领取奖励
      await sleep(1500)
      $emit.emit('I-study-week-forward', data)
    } catch (error) {
      gameLogger.error('处理学习答题响应失败:', error)
    }
  });
  //
  onSome(['I-study'], (data: XyzwSession) => {
    const { body, gameData } = data;
    const maxCorrectNum = body.role.study.maxCorrectNum
    const beginTime = body.role.study.beginTime
    const isStudyCompleted = maxCorrectNum >= 10 && isInCurrentWeek(beginTime * 1000)

    // 更新答题完成状态
    if (!gameData.value.studyStatus) {
      gameData.value.studyStatus = {}
    }
    gameData.value.studyStatus.thisWeek = isStudyCompleted
    gameData.value.studyStatus.isCompleted = isStudyCompleted
    gameData.value.studyStatus.maxCorrectNum = maxCorrectNum

    gameLogger.info(`答题状态更新: maxCorrectNum=${maxCorrectNum}, 完成状态=${isStudyCompleted}`)
  });
  // 
  onSome(['I-study-week-forward'], async (data: XyzwSession) => {
    gameLogger.info('开始领取答题奖励')
    const { gameData, client } = data;
    // 更新状态为正在领取奖励
    gameData.value.studyStatus.status = 'claiming_rewards'

    if (!client) {
      gameLogger.error('无法领取答题奖励：WebSocket 客户端不可用')
      return
    }

    // 逐个领取等级奖励 (1-10)，并校验服务端响应。
    // 使用 sendWithPromise 等待响应：code===0 视为成功，否则会 reject（含错误码描述，如“已领取”）。
    // 逐个 await 可天然串行化请求，避免触发服务端限流，也保证响应能正确匹配到对应请求。
    let claimedCount = 0
    let skippedCount = 0
    for (let rewardId = 1; rewardId <= 10; rewardId++) {
      try {
        const resp = await client.sendWithPromise('study_claimreward', { rewardId }, 5000)
        claimedCount++
        gameLogger.verbose(`奖励领取成功: rewardId=${rewardId}`, resp)
      } catch (error) {
        // 服务端返回错误码（如该等级奖励已领取/暂不可领取）或请求超时都会进入这里
        skippedCount++
        gameLogger.warn(
          `奖励未领取 (rewardId=${rewardId}): ${error instanceof Error ? error.message : String(error)}`
        )
      }
      // 节流，避免请求过快触发服务端限流
      if (rewardId < 10) {
        await sleep(200)
      }
    }

    gameLogger.info(`一键答题完成！成功领取 ${claimedCount} 个奖励，${skippedCount} 个未领取（多为已领取或暂不可领取）`)

    // 更新状态为完成
    gameData.value.studyStatus.status = 'completed'

    // 3秒后重置状态
    await new Promise(resolve => setTimeout(resolve, 1000))
    gameData.value.studyStatus = {
      isAnswering: false,
      questionCount: 0,
      answeredCount: 0,
      status: '',
      timestamp: null
    }

    // 1秒后更新游戏数据
    try {
      // client?.send('role_getroleinfo', {})
      client?.debounceSend('role_getroleinfo', {})
      gameLogger.debug('已请求更新角色信息')
    } catch (error) {
      gameLogger.error('请求角色信息更新失败:', error)
    }
  });
}