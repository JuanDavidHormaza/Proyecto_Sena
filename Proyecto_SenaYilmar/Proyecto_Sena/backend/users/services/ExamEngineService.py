"""
Alias / Proxy module for ExamEngineService to ensure clean import compatibility across the backend.
"""
from .exam_engine_service import ExamEngineService, get_difficulty_tier

__all__ = ['ExamEngineService', 'get_difficulty_tier']
