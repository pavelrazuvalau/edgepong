import { Injectable } from '@nestjs/common';
import { Result } from '@edgepong/domain';
import { shape } from '@edgepong/contracts';
import { run } from '../domain/a-rules.js';
export const x = [Injectable, Result, shape, run];
